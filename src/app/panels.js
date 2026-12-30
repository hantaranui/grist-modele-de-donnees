import { buildConnections } from "../data/connections.js";
import { isEffectivelyEmpty } from "../data/documentState.js";
import { computeModelHealth } from "../data/health.js";
import { isStagingEmpty, stagedFieldCount, stagedLinkCount } from "../data/staging.js";
import { renderHealthPanel } from "../render/health.js";
import { renderLegend } from "../render/legend.js";

// Tout ce qui entoure le schéma : compteurs, Légende, « Santé du modèle »,
// message d'accueil et brouillon en attente.
export function setupPanels(app) {
  const { dom, state, tables } = app;

  // Compteurs du haut et « Santé du modèle ». À appeler quand les tables
  // changent, jamais dans renderAll : le panneau serait reconstruit à chaque
  // affichage et le clavier y perdrait sa place.
  function updateStats() {
    dom.statTables.textContent = String(tables.length);
    dom.statFields.textContent = String(tables.reduce((n, t) => n + t.fields.length, 0));
    dom.statLinks.textContent = String(buildConnections(tables).length);
    renderHealthPanel(dom.healthBody, computeModelHealth(tables), (tableId, fieldName) =>
      fieldName ? app.jumpToField(tableId, fieldName) : app.jumpTo(tableId)
    );
  }

  // Document vide (nouveau document, ou table par défaut jamais touchée) :
  // un guide de démarrage vaut mieux qu'un canvas vide et silencieux. Réévalué
  // à chaque rendu (pas figé à l'ouverture) : dès qu'une vraie table apparaît
  // (première validation réussie) ou qu'un brouillon est en cours, cet écran
  // ne doit plus jamais recouvrir le canvas.
  function updateEmptyStateOverlay() {
    const shouldShow = isEffectivelyEmpty(tables) && !state.editMode && isStagingEmpty(state.staging);
    dom.emptyState.classList.toggle("is-visible", shouldShow);
    updateInertAreas();
  }

  // « inert » : zone impossible à cliquer et à atteindre au clavier.
  // - Sous le message d'accueil : tout ce qu'il recouvre, et la barre latérale.
  // - Pendant l'écriture dans Grist : ce qui permet de changer le brouillon, sinon
  //   un ajout fait à ce moment serait perdu.
  // - Sur téléphone, derrière un volet ouvert : le schéma.
  function updateInertAreas() {
    const isCovered = dom.emptyState.classList.contains("is-visible");
    [dom.sidebar, dom.legend, dom.healthPanel, dom.zoomControls, dom.phoneBar].forEach((el) => {
      el.toggleAttribute("inert", isCovered);
    });
    const isUnderSheet = document.body.classList.contains("has-sheet"); // téléphone
    dom.canvasWrap.toggleAttribute("inert", isCovered || state.isSubmitting || isUnderSheet);
    dom.editModeBanner.toggleAttribute("inert", state.isSubmitting);
  }

  function updateStagingToolbar() {
    const empty = isStagingEmpty(state.staging);
    dom.stagingCount.hidden = empty;
    dom.discardStagingBtn.hidden = empty;
    dom.commitSchemaBtn.hidden = empty;
    if (empty) return;
    const linkCount = stagedLinkCount(state.staging);
    const fieldCount = stagedFieldCount(state.staging) - linkCount;
    const tableCount = state.staging.tables.length;
    const parts = [];
    if (tableCount) parts.push(`${tableCount} table${tableCount > 1 ? "s" : ""}`);
    if (fieldCount) parts.push(`${fieldCount} champ${fieldCount > 1 ? "s" : ""}`);
    if (linkCount) parts.push(`${linkCount} liaison${linkCount > 1 ? "s" : ""}`);
    dom.stagingCount.textContent = `${parts.join(", ")} en attente`;
  }

  // Ouverture / fermeture d'un panneau du bas (Légende, Santé du modèle).
  // - Le bouton d'en-tête annonce son état avec aria-expanded.
  // - Échap referme le panneau si le focus est dedans, et rend le focus au bouton.
  function bindPanelToggle(panelEl, buttonEl) {
    buttonEl.addEventListener("click", () => {
      // Sur téléphone, le panneau est un volet : le toucher le ferme (voir phone.js).
      if (app.isPhone()) {
        app.closeSheet();
        return;
      }
      const isCollapsed = panelEl.classList.toggle("is-collapsed");
      buttonEl.setAttribute("aria-expanded", String(!isCollapsed));
    });
    panelEl.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || panelEl.classList.contains("is-collapsed")) return;
      panelEl.classList.add("is-collapsed");
      buttonEl.setAttribute("aria-expanded", "false");
      buttonEl.focus();
    });
  }

  renderLegend(dom.legendBody);
  bindPanelToggle(dom.legend, dom.legendToggle);
  bindPanelToggle(dom.healthPanel, dom.healthToggle);
  updateStats();

  Object.assign(app, { updateStats, updateEmptyStateOverlay, updateInertAreas, updateStagingToolbar });
}
