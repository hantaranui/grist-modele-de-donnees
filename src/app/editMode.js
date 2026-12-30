import { parseChoiceOptions, sanitizeLabel } from "../data/gristWrite.js";
import {
  addStagedField,
  addStagedTable,
  ownerOf,
  removeStagedField,
  removeStagedTable,
  validateNewFieldName,
  validateNewTableName
} from "../data/staging.js";
import { createDraftTableCard } from "../render/draftCard.js";
import { createDraftFieldRow, isChoiceLikeType } from "../render/draftField.js";
import { CARD_W } from "../constants.js";

// Mode édition : préparer des tables et des champs en brouillon. Rien n'est
// écrit dans Grist ici (voir schemaSubmit.js).
export function setupEditMode(app) {
  const { dom, state, tables } = app;

  // Un seul brouillon éphémère (formulaire de nom) à la fois : pas d'actions
  // groupées, chaque ajout au brouillon reste unitaire et
  // délibéré. Le brouillon de schéma lui-même (state.staging) n'a pas cette
  // limite : on peut y accumuler autant de tables/champs/liaisons qu'on veut
  // avant de valider.
  let activeDraftCancel = null;

  function hasActiveDraft() {
    return activeDraftCancel !== null;
  }

  function setActiveDraft(cancelFn) {
    activeDraftCancel = cancelFn;
    dom.canvasContent.classList.add("is-drafting");
    dom.newTableBtn.disabled = true;
  }

  function clearActiveDraft() {
    activeDraftCancel = null;
    dom.canvasContent.classList.remove("is-drafting");
    dom.newTableBtn.disabled = false;
  }

  // Ferme le formulaire en cours, s'il y en a un.
  function cancelActiveDraft() {
    activeDraftCancel?.();
  }

  // Première protection contre une écriture involontaire dans Grist : en
  // dehors de ce mode, rien de tout ceci n'est même accessible (aucune
  // interaction de création possible).
  function setEditMode(on) {
    if (on) app.closeSearchResults(); // en édition, la recherche estompe seulement
    // Activer ou quitter le mode édition retire aussi le focus.
    if (state.focused) app.leaveFocus();
    state.editMode = on;
    dom.editModeToggle.classList.toggle("is-active", on);
    dom.editModeToggle.setAttribute("aria-pressed", String(on));
    dom.editModeBanner.classList.toggle("is-visible", on);
    app.renderAll();
    if (on) return;
    app.showSearchResults(); // un mot est peut-être encore cherché
    app.refreshScreen(); // l'écran a pu devenir celui d'un téléphone entre-temps
  }

  // Petit formulaire éphémère pour nommer une nouvelle table brouillon —
  // rien n'est écrit dans Grist ici, seulement ajouté à state.staging.
  function startNewTableDraft() {
    if (activeDraftCancel) return;
    const rect = dom.canvasWrap.getBoundingClientRect();
    const zoom = state.zoom || 1;
    // Décale chaque nouvelle table en cascade par rapport aux précédentes
    // déjà en brouillon : sans ça, plusieurs clics sur "Nouvelle table" sans
    // bouger la vue empilent toutes les cartes exactement au même endroit.
    const cascade = state.staging.tables.length * 60;
    const x = Math.max(0, (dom.canvasWrap.scrollLeft + rect.width / 2) / zoom - CARD_W / 2) + cascade;
    const y = Math.max(0, (dom.canvasWrap.scrollTop + rect.height / 2) / zoom - 40) + cascade;
    const card = createDraftTableCard({ x, y });
    dom.canvasContent.appendChild(card);
    setActiveDraft(cancelDraftTable);

    const input = card.querySelector(".draft-name-input");
    const addBtn = card.querySelector(".draft-create");
    const cancelBtn = card.querySelector(".draft-cancel");
    const errorEl = card.querySelector(".draft-error");

    input.addEventListener("input", () => {
      addBtn.disabled = sanitizeLabel(input.value).length === 0;
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !addBtn.disabled) addToStage();
      if (e.key === "Escape") cancelDraftTable();
    });
    cancelBtn.addEventListener("click", () => cancelDraftTable());
    addBtn.addEventListener("click", addToStage);
    input.focus();

    function cancelDraftTable() {
      card.remove();
      clearActiveDraft();
    }

    function addToStage() {
      const name = sanitizeLabel(input.value);
      if (!name) return;
      const error = validateNewTableName(state.staging, tables, name);
      if (error) {
        errorEl.hidden = false;
        errorEl.textContent = error;
        return;
      }
      state.staging = addStagedTable(state.staging, name);
      state.positions[name] = { x, y };
      state.defaultPositions[name] = { x, y };
      cancelDraftTable();
      app.renderAll();
    }
  }

  // Petit formulaire éphémère pour nommer un nouveau champ (sur une table
  // réelle ou elle-même en brouillon) — même principe, rien n'est encore
  // écrit dans Grist.
  function startFieldDraft(tableId, addRowEl) {
    if (activeDraftCancel) return;
    const owner = ownerOf(state.staging, tableId);
    const row = createDraftFieldRow();
    addRowEl.insertAdjacentElement("beforebegin", row);
    addRowEl.hidden = true;
    // Le formulaire de champ (plusieurs lignes) grandit la carte au-delà de
    // sa hauteur habituelle : sans ça, ses propres boutons peuvent se
    // retrouver sous la carte suivante dans une disposition dense.
    const card = addRowEl.closest(".table-card");
    if (card) card.style.zIndex = "20";
    setActiveDraft(cancelFieldDraft);

    const nameInput = row.querySelector(".draft-field-name");
    const typeSelect = row.querySelector(".draft-field-type");
    const choicesInput = row.querySelector(".draft-field-choices");
    const addBtn = row.querySelector(".draft-field-create");
    const cancelBtn = row.querySelector(".draft-field-cancel");
    const errorEl = row.querySelector(".draft-field-error");

    function updateChoicesVisibility() {
      choicesInput.hidden = !isChoiceLikeType(typeSelect.value);
    }

    nameInput.addEventListener("input", () => {
      addBtn.disabled = sanitizeLabel(nameInput.value).length === 0;
    });
    nameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !addBtn.disabled) addToStage();
      if (e.key === "Escape") cancelFieldDraft();
    });
    typeSelect.addEventListener("change", updateChoicesVisibility);
    choicesInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !addBtn.disabled) addToStage();
      if (e.key === "Escape") cancelFieldDraft();
    });
    cancelBtn.addEventListener("click", () => cancelFieldDraft());
    addBtn.addEventListener("click", addToStage);
    nameInput.focus();

    function cancelFieldDraft() {
      row.remove();
      addRowEl.hidden = false;
      if (card) card.style.zIndex = "";
      clearActiveDraft();
    }

    function addToStage() {
      const name = sanitizeLabel(nameInput.value);
      if (!name) return;
      const error = validateNewFieldName(state.staging, tables, owner, name);
      if (error) {
        errorEl.hidden = false;
        errorEl.textContent = error;
        return;
      }
      const type = typeSelect.value;
      const choices = isChoiceLikeType(type) ? parseChoiceOptions(choicesInput.value) : [];
      state.staging = addStagedField(state.staging, owner, { name, type, choices });
      cancelFieldDraft();
      app.renderAll();
    }
  }

  function removeStagedTableAndRerender(tableId) {
    state.staging = removeStagedTable(state.staging, tableId);
    app.renderAll();
  }

  function removeStagedFieldAndRerender(tableId, fieldName) {
    state.staging = removeStagedField(state.staging, ownerOf(state.staging, tableId), fieldName);
    app.renderAll();
  }

  dom.editModeToggle.addEventListener("click", () => setEditMode(!state.editMode));
  dom.newTableBtn.addEventListener("click", () => startNewTableDraft());

  Object.assign(app, {
    hasActiveDraft,
    cancelActiveDraft,
    startFieldDraft,
    removeStagedTableAndRerender,
    removeStagedFieldAndRerender
  });
}
