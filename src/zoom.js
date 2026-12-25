export const MIN_ZOOM = 0.15;
export const MAX_ZOOM = 2.5;
export const ZOOM_STEP = 1.2;

// Réglages du zoom à la molette (faciles à ajuster).
export const WHEEL_ZOOM_SENSITIVITY = 0.01; // plus grand = zoom plus rapide
export const WHEEL_DELTA_MAX = 10; // limite d'un seul événement, en pixels
export const SCROLL_ZOOM_RATIO = 0.2; // Cmd + molette : delta multiplié par ce rapport
const WHEEL_LINE_PX = 16; // deltaMode 1 : une ligne = 16 px
const WHEEL_PAGE_PX = 800; // deltaMode 2 : une page = 800 px

export function clampZoom(value) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

// Facteur de zoom pour un événement de molette : > 1 si on remonte la molette
// (deltaY négatif), < 1 sinon. Pas de limites MIN/MAX ici : voir clampZoom.
export function wheelZoomFactor(deltaY, deltaMode = 0) {
  let delta = deltaY;
  if (deltaMode === 1) delta *= WHEEL_LINE_PX;
  else if (deltaMode === 2) delta *= WHEEL_PAGE_PX;
  delta = Math.min(WHEEL_DELTA_MAX, Math.max(-WHEEL_DELTA_MAX, delta));
  return Math.exp(-delta * WHEEL_ZOOM_SENSITIVITY);
}

// Boîte englobante de toutes les tables, dans l'espace de coordonnées non
// zoomé du canvas — sert à calculer le zoom et le défilement pour "Ajuster".
export function tablesBounds(tables, positions, cardWidth, cardHeightFn) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  tables.forEach((t) => {
    const pos = positions[t.id];
    const h = cardHeightFn(t);
    minX = Math.min(minX, pos.x);
    minY = Math.min(minY, pos.y);
    maxX = Math.max(maxX, pos.x + cardWidth);
    maxY = Math.max(maxY, pos.y + h);
  });
  return { minX, minY, maxX, maxY };
}

// Niveau de zoom qui fait tenir `bounds` dans `viewport`, avec une marge.
// Plafonné à 100% : "Ajuster" ne doit jamais agrandir un petit schéma
// au-delà de sa taille réelle, seulement le réduire si besoin.
export function computeFitZoom(bounds, viewport, padding = 60) {
  const contentW = bounds.maxX - bounds.minX;
  const contentH = bounds.maxY - bounds.minY;
  if (!(contentW > 0) || !(contentH > 0)) return 1;
  const scale = Math.min((viewport.width - padding) / contentW, (viewport.height - padding) / contentH);
  return Math.max(MIN_ZOOM, Math.min(1, scale));
}

// Zoom du mode focus : comme "Ajuster", mais jamais sous FOCUS_MIN_ZOOM
// (les textes restent lisibles).
export const FOCUS_MIN_ZOOM = 0.5;

// Vrai si le schéma ne tient pas en restant lisible : le zoom d'ajustement
// serait strictement sous FOCUS_MIN_ZOOM (les tables liées doivent être résumées).
export function needsFocusSummary(bounds, viewport) {
  return computeFitZoom(bounds, viewport) < FOCUS_MIN_ZOOM;
}

export function computeFocusZoom(bounds, viewport) {
  return Math.max(FOCUS_MIN_ZOOM, computeFitZoom(bounds, viewport));
}
