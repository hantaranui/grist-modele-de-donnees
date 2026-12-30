import { isStagingEmpty } from "../data/staging.js";
import { exportFocusPdf, exportFullPdf } from "../render/pdfExport.js";
import { focusWireRoutes } from "../geometry.js";

// Bouton « Télécharger » : le PDF de ce qu'on regarde, focus ou modèle entier.
export function setupDownloadPdf(app) {
  const { dom, state, tables } = app;

  // On télécharge ce qu'on regarde : « Toutes les liaisons » donne le modèle
  // entier, une table choisie donne son focus, sinon le bouton est grisé.
  function updateDownloadButton() {
    // Un brouillon n'existe pas encore dans Grist : pas de PDF tant qu'il est là.
    const hasDraft = !isStagingEmpty(state.staging);
    const canDownloadFull = !hasDraft && state.showAll && tables.length > 0;
    const canDownloadFocus = !hasDraft && !state.showAll && Boolean(state.focusPositions && state.focused);
    dom.downloadPdf.disabled = !(canDownloadFull || canDownloadFocus);
    dom.phonePdfBtn.disabled = dom.downloadPdf.disabled;
    if (canDownloadFull) dom.downloadPdf.title = "Télécharger le modèle entier en PDF";
    else if (canDownloadFocus) dom.downloadPdf.title = "Télécharger le focus en PDF";
    else if (hasDraft) dom.downloadPdf.title = "Validez ou annulez d'abord le brouillon du mode édition";
    else if (tables.length === 0) dom.downloadPdf.title = "Aucune table à télécharger";
    else if (state.editMode) dom.downloadPdf.title = "Passez sur « Toutes les liaisons » pour télécharger le modèle entier";
    else dom.downloadPdf.title = "Choisissez une table, ou passez sur « Toutes les liaisons »";
    dom.phonePdfBtn.title = dom.downloadPdf.disabled ? "Choisissez une table, ou touchez « Tout voir »" : "";
  }

  // Crée le PDF du focus. Renvoie le nom du fichier.
  function downloadFocusPdf() {
    const display = app.getDisplay();
    const view = app.currentView(display);
    // Les vraies tables complètes (tous les champs), même si l'écran les résume.
    const shownIds = new Set(view.tables.map((t) => t.id));
    const fullTables = display.displayTables.filter((t) => shownIds.has(t.id));
    const positions = app.focusPdfPositions(view);
    const routes = focusWireRoutes(view.connections, positions, state.focused);
    return exportFocusPdf({
      shownTables: view.tables,
      fullTables,
      connections: view.connections,
      positions,
      routes,
      focusedId: state.focused,
      date: new Date()
    });
  }

  // Télécharge ce qu'on regarde, puis prévient avec un message.
  function downloadPdf() {
    if (dom.downloadPdf.disabled) return;
    try {
      // Le bouton est grisé s'il y a un brouillon : le PDF ne montre que de vraies tables.
      const fileName = state.showAll ? exportFullPdf({ tables, date: new Date() }) : downloadFocusPdf();
      app.showToast(`PDF téléchargé : ${fileName}`);
    } catch {
      // Rien n'est écrit dans la console : le message suffit à l'utilisateur.
      app.showToast("Le PDF n'a pas pu être créé.");
    }
  }

  dom.downloadPdf.addEventListener("click", downloadPdf);
  dom.phonePdfBtn.addEventListener("click", downloadPdf);

  Object.assign(app, { updateDownloadButton });
}
