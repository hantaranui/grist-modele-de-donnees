import { TABLES } from "./data/tables.js";
import { markBrokenReferences } from "./data/referenceIntegrity.js";
import { createState, resetPositions } from "./state.js";
import { createToast } from "./render/toast.js";
import { createTooltipController } from "./render/tooltip.js";
import { setupDisplay } from "./app/display.js";
import { setupDownloadPdf } from "./app/downloadPdf.js";
import { setupEditMode } from "./app/editMode.js";
import { setupFocusMode } from "./app/focusMode.js";
import { setupLinkDrawing } from "./app/linkDrawing.js";
import { setupPanDrag } from "./app/panDrag.js";
import { setupPanels } from "./app/panels.js";
import { setupPhone } from "./app/phone.js";
import { setupSchemaSubmit } from "./app/schemaSubmit.js";
import { setupSearchResults } from "./app/searchResults.js";
import { setupViewport } from "./app/viewport.js";

// Démarre l'application et relie ses parties (dossier src/app/).
// Chaque partie reçoit le même objet « app » : elle y lit l'état commun (dom,
// state, tables) et y ajoute les fonctions dont les autres ont besoin. Une partie
// appelle donc une autre avec app.nomDeLaFonction().
export function initApp(dom, rawTables = TABLES, options = {}) {
  const { isLiveGrist = false } = options;
  // Bande « Démonstration » : cachée dans Grist, visible ailleurs.
  dom.demoBanner.hidden = isLiveGrist;

  // « tables » est toujours le même tableau : on change son contenu, jamais l'objet.
  const tables = markBrokenReferences(rawTables);
  const state = createState(tables);
  const app = {
    dom,
    state,
    tables,
    isLiveGrist,
    showToast: createToast(dom.toast),
    tooltip: createTooltipController(dom.tooltip, dom.ttTable, dom.ttName, dom.ttType, dom.ttExtra)
  };

  setupPhone(app);
  setupViewport(app);
  setupDisplay(app);
  setupPanels(app);
  setupFocusMode(app);
  setupSearchResults(app);
  setupDownloadPdf(app);
  setupEditMode(app);
  setupLinkDrawing(app);
  setupSchemaSubmit(app);
  setupPanDrag(app);

  dom.modeFocusBtn.addEventListener("click", () => {
    app.setShowAll(false);
    app.refreshWires();
    app.updateDownloadButton();
  });

  dom.modeAllBtn.addEventListener("click", () => {
    app.setShowAll(true);
    if (state.focused) app.leaveFocusToResults(); // les deux modes s'excluent
    app.refreshWires();
    app.updateDownloadButton();
  });

  dom.resetLayout.addEventListener("click", () => {
    // « Réinitialiser » rend la vue de départ : aucune table choisie, recherche
    // vide, « Toutes les liaisons » éteint, disposition automatique.
    if (state.focused) app.leaveFocus();
    app.clearSearch();
    app.setShowAll(false);
    app.updateDownloadButton();
    const positions = resetPositions(state);
    dom.canvasContent.querySelectorAll(".table-card").forEach((card) => {
      const pos = positions[card.dataset.id];
      if (!pos) return;
      card.style.left = `${pos.x}px`;
      card.style.top = `${pos.y}px`;
    });
    const view = app.currentView(app.getDisplay());
    app.drawWires(view); // liaisons masquées, comme au départ
    app.updateCanvasSize(view.tables); // les tables ont changé de place
    app.fitToView();
  });

  app.renderAll();
  // Téléphone ou ordinateur : décidé quand la taille de l'écran est connue.
  app.fitWhenReady(() => (app.isPhone() ? app.showStartTable() : app.fitToView()));
}
