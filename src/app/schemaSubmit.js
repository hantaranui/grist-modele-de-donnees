import { fetchRawDataSectionsByTableRef, fetchRawGristMetadata, loadFromGrist } from "../data/gristSource.js";
import { applyActionsToGrist } from "../data/gristWrite.js";
import { markBrokenReferences } from "../data/referenceIntegrity.js";
import {
  buildAddColumnActions,
  buildAddTableActions,
  buildRawDataFieldActions,
  buildVisibleColActions,
  findMissingSchemaItems,
  resolveStagedTableNames
} from "../data/schemaCommit.js";
import {
  buildSchemaSummaryText,
  createStagingState,
  isStagingEmpty,
  resolveStagedFieldReferences
} from "../data/staging.js";
import { tableById } from "../data/tables.js";
import { showConfirmDialog } from "../render/confirmDialog.js";

// Validation du brouillon : le seul endroit de src/app/ qui écrit dans Grist,
// toujours après la fenêtre de confirmation.
export function setupSchemaSubmit(app) {
  const { dom, state, tables, isLiveGrist } = app;

  function commitSchema() {
    if (isStagingEmpty(state.staging)) return;
    const summary = buildSchemaSummaryText(state.staging);
    showConfirmDialog(dom, {
      message: isLiveGrist
        ? `Valider ce schéma dans le document Grist ?\n\n${summary}`
        : `Simuler la validation de ce schéma ? Hors document Grist ici : rien n'est écrit, c'est un aperçu local.\n\n${summary}`,
      confirmLabel: "Valider",
      onConfirm: () => submitSchema()
    });
  }

  // Simulation hors de Grist (démonstration publiée ou développement local) :
  // applique le brouillon aux données locales et rafraîchit l'affichage,
  // sans rien écrire réellement nulle part.
  function applyStagingLocally(staging) {
    staging.tables.forEach((t) => {
      tables.push({ id: t.name, group: t.group, fields: [] });
      state.positions[t.name] = state.positions[t.name] || { x: 0, y: 0 };
      state.defaultPositions[t.name] = state.defaultPositions[t.name] || { x: 0, y: 0 };
    });
    staging.fields.forEach((f) => {
      const table = tableById(tables, f.owner.id);
      if (!table) return;
      const field = { name: f.name, type: f.type };
      if (f.ref) field.ref = f.ref.id;
      // Colonne à afficher : sans elle, « Santé du modèle » compte la liaison
      // comme affichant l'identifiant de ligne.
      if (f.displayField) field.displayColumn = f.displayField;
      if (f.choices && f.choices.length) field.choices = f.choices;
      table.fields.push(field);
    });
    app.updateStats();
  }

  function simulateSubmit() {
    applyStagingLocally(state.staging);
    state.staging = createStagingState();
    app.renderAll();
    app.showToast("Schéma ajouté (simulation locale, hors document Grist).");
  }

  // Relit l'état réel du document Grist et rafraîchit l'affichage en place,
  // sans rechargement de page — utilisé juste après une écriture réelle pour
  // vérifier ce qui a vraiment été appliqué avant de l'afficher comme tel
  // (jamais de succès supposé en silence). Plus fiable qu'un rechargement de
  // page (qui repasse par toute la poignée de main Grist) et ça préserve la
  // disposition du canvas (zoom, cartes déplacées à la main).
  async function refreshFromGrist() {
    const freshTables = markBrokenReferences(await loadFromGrist());

    // Une table déjà connue garde sa position (éventuellement déplacée à la
    // main) ; seule une table tout juste apparue reçoit la position calculée
    // par la disposition automatique.
    freshTables.forEach((t) => {
      if (!state.positions[t.id]) {
        state.positions[t.id] = { x: t.x, y: t.y };
        state.defaultPositions[t.id] = { x: t.x, y: t.y };
      }
    });

    tables.length = 0;
    tables.push(...freshTables);

    app.updateStats();
    app.renderAll();
  }

  // Étape 1 : crée les tables, puis relit le document pour connaître leurs vrais noms.
  // Champs résolus : owner/ref pointant vers des id réels plutôt que vers
  // le nom brouillon d'origine, une fois que sa table existe pour de vrai
  // (voir resolveStagedFieldReferences) — sans cette étape, une colonne
  // visant une table dont le nom demandé contenait un espace ou un autre
  // caractère non valide échoue avec "No such table" côté Grist, quel que
  // soit le nombre de tentatives (rien ne re-résout jamais ce nom).
  async function writeTables(staging, progress) {
    const tableActions = buildAddTableActions(staging);
    if (!tableActions.length) return { fields: staging.fields, tableNames: {} };
    const { tableRows: beforeRows } = await fetchRawGristMetadata();
    await applyActionsToGrist(tableActions);
    // Les tables existent : une erreur à partir d'ici n'est plus « rien n'a été écrit ».
    progress.hasNewTables = true;
    progress.phase = "relecture";
    const { tableRows: afterRows } = await fetchRawGristMetadata();
    const tableNames = resolveStagedTableNames(staging.tables, beforeRows, afterRows);
    return { fields: resolveStagedFieldReferences(staging.fields, tableNames), tableNames };
  }

  // Étape 3 (best-effort, en deux volets) : a) règle visibleCol sur les
  // liaisons pour lesquelles une colonne à afficher a été choisie ; b)
  // ajoute chaque colonne tout juste créée à la section "Données
  // brutes" de sa table, sans quoi elle n'apparaît dans aucune vue
  // existante avant une action manuelle dans Grist (repéré en
  // pratique). Les deux ont besoin des id internes tout juste créés,
  // d'où la relecture brute à ce stade.
  // Renvoie un avertissement à ajouter au message final, vide si tout va bien.
  async function writeExtraSettings(fields) {
    try {
      const { tableRows, columnRows } = await fetchRawGristMetadata();
      const visibleColActions = buildVisibleColActions({ fields }, tableRows, columnRows);
      if (visibleColActions.length) await applyActionsToGrist(visibleColActions);

      const rawDataSectionByTableRef = await fetchRawDataSectionsByTableRef();
      const rawDataFieldActions = buildRawDataFieldActions(fields, tableRows, columnRows, rawDataSectionByTableRef);
      if (rawDataFieldActions.length) await applyActionsToGrist(rawDataFieldActions);
      return "";
    } catch {
      return " (certains réglages annexes — colonne à afficher des liaisons, visibilité dans Données brutes — n'ont pas pu être appliqués automatiquement ; vérifie dans Grist si besoin.)";
    }
  }

  // Écrit le brouillon dans Grist en deux temps (voir data/schemaCommit.js
  // pour le détail et le compromis assumé) : d'abord les tables, puis — une
  // fois qu'elles existent réellement — les colonnes (simples et liaisons),
  // pour ne jamais supposer qu'une colonne peut viser une table créée juste
  // avant dans le même lot sans l'avoir vérifié.
  // progress.phase dit jusqu'où l'écriture est allée, pour un message juste en cas d'échec.
  async function writeSchema(staging, progress) {
    const { fields, tableNames } = await writeTables(staging, progress);
    // Les tables existent désormais réellement : on retire cette partie du
    // brouillon ; les champs gardent leur résolution même si l'étape 2
    // échoue et qu'il faut relancer juste elle (un nouveau submitSchema
    // relira ces owner/ref déjà réels, sans avoir besoin de tout refaire).
    state.staging = { tables: [], fields };

    // Étape 2 : les colonnes.
    progress.phase = "champs";
    const columnActions = buildAddColumnActions({ fields });
    if (columnActions.length) await applyActionsToGrist(columnActions);
    // Le schéma existe désormais réellement (tables et colonnes) : le
    // brouillon est entièrement vidé à partir d'ici, quoi qu'il arrive à
    // l'étape 3 ci-dessous (réglage cosmétique de la colonne affichée,
    // pas une donnée qui pourrait se retrouver en double si on retentait).
    state.staging = createStagingState();
    progress.phase = "affichage";

    const warning = await writeExtraSettings(fields);
    await refreshFromGrist();
    return submitReport(findMissingSchemaItems({ tables: staging.tables, fields }, tables, tableNames), warning);
  }

  function submitReport({ missingTables, missingFields }, warning) {
    if (missingTables.length === 0 && missingFields.length === 0) {
      return `Schéma validé — tout apparaît bien dans le document.${warning}`;
    }
    const parts = [];
    if (missingTables.length) parts.push(`tables : ${missingTables.join(", ")}`);
    if (missingFields.length) parts.push(`champs : ${missingFields.join(", ")}`);
    return `Schéma envoyé, mais certains éléments n'apparaissent pas tels quels (${parts.join(" ; ")}) — vérifie dans Grist.${warning}`;
  }

  function failureReport({ phase, hasNewTables }, err) {
    const message = err && err.message ? err.message : err;
    if (phase === "tables") {
      return `Échec de la création des tables : ${message} — le brouillon est conservé, rien n'a été écrit.`;
    }
    if (phase === "relecture") {
      return `Les tables ont été créées, mais le document n'a pas pu être relu : ${message}. Recharge le widget avant de continuer : valider de nouveau créerait ces tables en double.`;
    }
    if (phase === "affichage") {
      return `Le schéma a bien été créé dans Grist, mais l'affichage n'a pas pu être mis à jour : ${message}. Recharge le widget pour le voir.`;
    }
    const start = hasNewTables ? "Les tables ont été créées, mais l'ajout" : "L'ajout";
    return `${start} des colonnes a échoué : ${message} — le brouillon des champs est conservé, tu peux réessayer.`;
  }

  async function submitSchema() {
    if (state.isSubmitting) return;
    if (!isLiveGrist) {
      simulateSubmit();
      return;
    }

    state.isSubmitting = true;
    app.updateInertAreas();
    dom.commitSchemaBtn.disabled = true;
    dom.discardStagingBtn.disabled = true;
    const progress = { phase: "tables", hasNewTables: false };
    try {
      app.showToast(await writeSchema(state.staging, progress));
    } catch (err) {
      app.showToast(failureReport(progress, err));
      if (progress.phase === "champs" || progress.phase === "affichage") {
        // Nouvel essai pour montrer ce qui a été créé. S'il échoue aussi, tant pis :
        // un rechargement manuel le montrera.
        await refreshFromGrist().catch(() => {});
      }
    } finally {
      state.isSubmitting = false;
      dom.commitSchemaBtn.disabled = false;
      dom.discardStagingBtn.disabled = false;
      app.renderAll();
    }
  }

  function discardStaging() {
    if (isStagingEmpty(state.staging)) return;
    state.staging = createStagingState();
    app.renderAll();
  }

  dom.commitSchemaBtn.addEventListener("click", () => commitSchema());
  dom.discardStagingBtn.addEventListener("click", () => discardStaging());
}
