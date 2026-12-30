import { CARD_W } from "../constants.js";
import { FOCUS_MARGIN, cardHeight } from "../layout.js";
import { STACK_MARGIN, stackZoom } from "../phoneLayout.js";
import { SCROLL_ZOOM_RATIO, ZOOM_STEP, clampZoom, computeFitZoom, tablesBounds, wheelZoomFactor } from "../zoom.js";

// Hors focus et hors recherche : place libre (px) à droite et en bas des tables.
const CANVAS_MARGIN = 600;

// Ce que l'on voit du schéma : zoom, défilement et taille de la zone.
export function setupViewport(app) {
  const { dom, state } = app;

  function applyZoom() {
    dom.canvasContent.style.transform = `scale(${state.zoom})`;
    const zoomText = `${Math.round(state.zoom * 100)}%`;
    dom.zoomLevel.textContent = zoomText;
    // Le nom accessible commence par le texte visible, écrit exactement pareil.
    dom.zoomLevel.setAttribute("aria-label", `${zoomText} — Réinitialiser le zoom`);
  }

  // Applique une valeur de zoom déjà calculée, sans la borner.
  function setExactZoom(value) {
    state.zoom = value;
    applyZoom();
  }

  function setZoom(value) {
    setExactZoom(clampZoom(value));
  }

  // Zoom centré sur un point donné (coordonnées écran) : le point sous le
  // curseur reste visuellement fixe pendant le zoom (molette + Ctrl/Cmd).
  function setZoomAround(value, clientX, clientY) {
    const rect = dom.canvasWrap.getBoundingClientRect();
    const contentX = (dom.canvasWrap.scrollLeft + clientX - rect.left) / state.zoom;
    const contentY = (dom.canvasWrap.scrollTop + clientY - rect.top) / state.zoom;
    setZoom(value);
    dom.canvasWrap.scrollLeft = contentX * state.zoom - (clientX - rect.left);
    dom.canvasWrap.scrollTop = contentY * state.zoom - (clientY - rect.top);
  }

  function viewportSize() {
    return { width: dom.canvasWrap.clientWidth, height: dom.canvasWrap.clientHeight };
  }

  // Place le milieu de ces limites au milieu de l'écran, au zoom actuel.
  function centerOn(bounds) {
    const viewport = viewportSize();
    const contentW = (bounds.maxX - bounds.minX) * state.zoom;
    const contentH = (bounds.maxY - bounds.minY) * state.zoom;
    dom.canvasWrap.scrollLeft = bounds.minX * state.zoom - (viewport.width - contentW) / 2;
    dom.canvasWrap.scrollTop = bounds.minY * state.zoom - (viewport.height - contentH) / 2;
  }

  function fitToView() {
    // En focus, « Ajuster » agit sur les tables affichées, avec leurs positions.
    const view = app.currentView(app.getDisplay());
    if (!view.tables.length) return;
    const bounds = tablesBounds(view.tables, view.positions, CARD_W, cardHeight);
    setExactZoom(computeFitZoom(bounds, viewportSize()));
    centerOn(bounds);
  }

  // Téléphone : les tables empilées, à la largeur de l'écran, depuis le haut.
  function frameStack() {
    setExactZoom(stackZoom(viewportSize().width));
    dom.canvasWrap.scrollLeft = 0;
    dom.canvasWrap.scrollTop = 0;
  }

  // Zoom et défilement actuels, à rendre plus tard avec restoreView.
  function rememberView() {
    return { zoom: state.zoom, scrollLeft: dom.canvasWrap.scrollLeft, scrollTop: dom.canvasWrap.scrollTop };
  }

  // Rend le zoom et le défilement mémorisés (à appeler une fois les cartes affichées).
  function restoreView(memory) {
    setExactZoom(memory.zoom);
    dom.canvasWrap.scrollLeft = memory.scrollLeft;
    dom.canvasWrap.scrollTop = memory.scrollTop;
  }

  // Agrandit la zone pour garder de la place libre à droite et en bas des tables
  // affichées : on peut ainsi continuer à défiler après elles. En focus et dans
  // les résultats de recherche, la marge est plus grande, pour pouvoir les centrer.
  function updateCanvasSize(tablesShown) {
    if (!tablesShown.length) return;
    const bounds = tablesBounds(tablesShown, app.currentPositions(), CARD_W, cardHeight);
    const isArranged = state.focusPositions || state.searchView;
    let margin = isArranged ? FOCUS_MARGIN : CANVAS_MARGIN;
    if (isArranged && app.isPhone()) margin = STACK_MARGIN; // pile à la largeur de l'écran
    dom.canvasContent.style.width = `${bounds.maxX + margin}px`;
    dom.canvasContent.style.height = `${bounds.maxY + margin}px`;
  }

  // Le premier ajustement attend que canvas-wrap ait une taille réelle avant
  // de calculer le zoom/défilement : dans l'iframe d'un widget Grist, le
  // conteneur peut encore mesurer 0×0 au moment où ce script s'exécute, le
  // temps que Grist termine de dimensionner le widget. Sans cette garde, le
  // calcul se fait sur une taille nulle et les tables restent collées en
  // haut à gauche au lieu d'être centrées.
  // showFirstView : ce qui place la vue au départ (sur téléphone, voir phone.js).
  function fitWhenReady(showFirstView = fitToView) {
    const hasSize = () => dom.canvasWrap.clientWidth > 0 && dom.canvasWrap.clientHeight > 0;
    if (hasSize()) {
      showFirstView();
      return;
    }
    const observer = new ResizeObserver(() => {
      if (!hasSize()) return;
      observer.disconnect();
      showFirstView();
    });
    observer.observe(dom.canvasWrap);
  }

  dom.zoomIn.addEventListener("click", () => setZoom(state.zoom * ZOOM_STEP));
  dom.zoomOut.addEventListener("click", () => setZoom(state.zoom / ZOOM_STEP));
  dom.zoomLevel.addEventListener("click", () => setZoom(1));
  dom.zoomFit.addEventListener("click", () => fitToView());

  dom.canvasWrap.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      // Pincement (ctrlKey) : delta brut. Cmd + molette : delta réduit
      // (SCROLL_ZOOM_RATIO) car la molette envoie de plus grandes valeurs.
      const delta = e.ctrlKey ? e.deltaY : e.deltaY * SCROLL_ZOOM_RATIO;
      const factor = wheelZoomFactor(delta, e.deltaMode);
      setZoomAround(state.zoom * factor, e.clientX, e.clientY);
    },
    { passive: false }
  );

  Object.assign(app, {
    setExactZoom,
    viewportSize,
    centerOn,
    fitToView,
    frameStack,
    rememberView,
    restoreView,
    updateCanvasSize,
    fitWhenReady
  });
}
