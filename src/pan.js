// Déplacement du schéma en tirant le fond ou le corps d'une table à la souris
// (fonctions pures).

export const DRAG_THRESHOLD = 3; // en dessous (px), c'est un simple clic

// Vrai si la souris a parcouru plus de DRAG_THRESHOLD pixels depuis le départ.
export function isDrag(startX, startY, x, y) {
  return Math.hypot(x - startX, y - startY) > DRAG_THRESHOLD;
}

// Nouvelle position de défilement pour que le schéma suive la souris :
// tirer vers la droite ou vers le bas fait reculer le défilement.
// `start` = { x, y, scrollLeft, scrollTop } au moment de l'appui.
export function panScroll(start, x, y) {
  return {
    scrollLeft: Math.max(0, start.scrollLeft - (x - start.x)),
    scrollTop: Math.max(0, start.scrollTop - (y - start.y)),
  };
}
