import { sanitizeLabel } from "../data/gristWrite.js";
import {
  addStagedField,
  isStagedTableName,
  ownerOf,
  stagedFieldsForOwner,
  validateNewFieldName
} from "../data/staging.js";
import { tableById } from "../data/tables.js";
import { showLinkDraftDialog } from "../render/linkDraftDialog.js";
import { canvasPointFromClient, elbowPath, tableAnchor } from "../geometry.js";

const SVG_NS = "http://www.w3.org/2000/svg";

// Mode édition : tracer une liaison à la souris d'une table à une autre, puis
// la nommer.
export function setupLinkDrawing(app) {
  const { dom, state, tables } = app;

  // Poignée dédiée sur chaque carte (voir render/cards.js) : mousedown y
  // démarre le tracé, indépendant du déplacement de carte (en-tête). Un trait
  // temporaire suit la souris jusqu'au relâchement sur une autre carte (ou
  // la même — une auto-référence est un cas réel et courant dans Grist).
  let linkDragState = null; // { sourceId, path }

  function startLinkDrag(sourceId, clientX, clientY) {
    if (app.hasActiveDraft()) return;
    const path = document.createElementNS(SVG_NS, "path");
    path.classList.add("wire", "is-drawing");
    dom.wires.appendChild(path);
    linkDragState = { sourceId, path };
    updateLinkDragPath(clientX, clientY);
  }

  function updateLinkDragPath(clientX, clientY) {
    if (!linkDragState) return;
    const rect = dom.canvasWrap.getBoundingClientRect();
    const a = tableAnchor(state.positions, linkDragState.sourceId, 0);
    const b = canvasPointFromClient(
      clientX,
      clientY,
      rect,
      dom.canvasWrap.scrollLeft,
      dom.canvasWrap.scrollTop,
      state.zoom || 1
    );
    linkDragState.path.setAttribute("d", elbowPath(a, b));
  }

  function cancelLinkDrag() {
    if (!linkDragState) return;
    linkDragState.path.remove();
    linkDragState = null;
  }

  window.addEventListener("mousemove", (e) => {
    if (!linkDragState) return;
    updateLinkDragPath(e.clientX, e.clientY);
  });

  window.addEventListener("mouseup", (e) => {
    if (!linkDragState) return;
    const { sourceId, path } = linkDragState;
    path.remove();
    linkDragState = null;
    // Hors de la fenêtre, l'élément visé peut être la page entière, sans « closest ».
    const targetCard = e.target.closest?.(".table-card");
    if (!targetCard) return; // relâché en dehors d'une carte : annulation silencieuse
    openLinkDraft(sourceId, targetCard.dataset.id);
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") cancelLinkDrag();
  });

  // Noms des champs déjà connus sur la table cible (réels ou eux-mêmes en
  // brouillon) — propose une "colonne à afficher" pour la liaison (visibleCol,
  // voir data/schemaCommit.js), à défaut de quoi Grist affiche l'identifiant
  // interne brut — repéré en pratique sur un vrai document.
  function targetFieldNames(targetId) {
    if (isStagedTableName(state.staging, targetId)) {
      return stagedFieldsForOwner(state.staging, "staged", targetId).map((f) => f.name);
    }
    const table = tableById(tables, targetId);
    return table ? table.fields.map((f) => f.name) : [];
  }

  // Boîte de nommage affichée après un tracé réussi (voir
  // render/linkDraftDialog.js) : ajoute un champ Référence/Référence
  // multiple en brouillon sur la table source, ciblant la table de dépose.
  function openLinkDraft(sourceId, targetId) {
    showLinkDraftDialog(dom, {
      sourceLabel: sourceId,
      targetLabel: targetId,
      defaultName: targetId,
      displayFieldOptions: targetFieldNames(targetId),
      onSubmit: (rawName, type, displayField) => {
        const name = sanitizeLabel(rawName);
        if (!name) return { error: "Le nom du champ ne peut pas être vide." };
        const owner = ownerOf(state.staging, sourceId);
        const error = validateNewFieldName(state.staging, tables, owner, name);
        if (error) return { error };
        const ref = ownerOf(state.staging, targetId);
        state.staging = addStagedField(state.staging, owner, { name, type, ref, displayField });
        app.renderAll();
      }
    });
  }

  Object.assign(app, { startLinkDrag });
}
