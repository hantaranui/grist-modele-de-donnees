import { CARD_W } from "./constants.js";
import { cardHeight } from "./layout.js";

// Téléphone : les tables sont empilées, de la même largeur que l'écran. Les
// liaisons passent dans une marge à gauche des cartes. Calculs sans écran.
const GUTTER = 34; // marge de gauche, où passent les liaisons
const EDGE = 12; // marge à droite, en haut et en bas
const GAP_Y = 20; // écart entre deux tables
const MAX_STACK_ZOOM = 1.4; // au-delà, le texte devient trop gros (téléphone couché)
const STACK_W = GUTTER + CARD_W + EDGE;

// Voies verticales des liaisons, en distance depuis le bord gauche des cartes.
// La première laisse la place à la flèche (10 px).
const FIRST_LANE = 14;
const LAST_LANE = 30;
const LANE_GAP = 13;

// Zoom pour que la pile remplisse la largeur de l'écran. Arrondi vers le bas :
// jamais un pixel de trop, donc pas de défilement de côté.
export function stackZoom(viewportWidth) {
  if (!(viewportWidth > 0)) return 1;
  return Math.min(MAX_STACK_ZOOM, Math.floor((viewportWidth / STACK_W) * 1000) / 1000);
}

// Empile les tables dans l'ordre reçu. Écran plus large que la pile : elle est
// centrée. Renvoie { [id]: { x, y } }.
export function stackLayout(tables, viewportWidth) {
  const freeSpace = Math.max(0, viewportWidth / stackZoom(viewportWidth) - STACK_W);
  const positions = {};
  let y = EDGE;
  tables.forEach((t) => {
    positions[t.id] = { x: freeSpace / 2 + GUTTER, y };
    y += cardHeight(t) + GAP_Y;
  });
  return positions;
}

// Place libre à garder à droite et en bas de la pile.
export const STACK_MARGIN = EDGE;

// Ordre des tables liées sous la table choisie, pour que les traits ne se
// croisent pas : la table liée au champ le plus bas vient en premier. Celles
// qui pointent vers le titre de la table choisie viennent en dernier.
export function stackOrder(linkedTables, connections, focusedId) {
  const lowestField = new Map();
  connections.forEach((c) => {
    if (c.from === c.to) return;
    let otherId, index;
    if (c.from === focusedId) [otherId, index] = [c.to, c.fieldIndex];
    else if (c.to === focusedId) [otherId, index] = [c.from, c.bidirectional ? c.toFieldIndex : -1];
    else return;
    lowestField.set(otherId, Math.max(lowestField.get(otherId) ?? -1, index));
  });
  const rank = (t) => lowestField.get(t.id) ?? -1;
  return [...linkedTables].sort((a, b) => rank(b) - rank(a)); // à égalité, l'ordre reçu est gardé
}

// Liaisons de la table choisie : départ et arrivée à gauche, avec une voie
// (laneX) chacune. Celles qui arrivent sur le titre de la table choisie
// partagent la voie la plus à l'extérieur. Renvoie une Map : clé -> route.
export function stackWireRoutes(connections, positions, focusedId) {
  const routes = new Map();
  if (!positions[focusedId]) return routes;
  const touching = connections.filter((c) => c.from === focusedId || c.to === focusedId);
  const toTitle = touching.filter((c) => c.to === focusedId && !c.bidirectional && c.from !== c.to);
  const fromFields = touching.filter((c) => !toTitle.includes(c));

  // De la voie la plus proche des cartes à la plus lointaine : d'abord les
  // champs du bas de la table choisie, reliés aux tables les plus proches.
  const fieldOf = (c) => (c.from === focusedId ? c.fieldIndex : c.toFieldIndex);
  fromFields.sort((a, b) => fieldOf(b) - fieldOf(a));
  const lanes = fromFields.map((c) => [c]);
  if (toTitle.length > 0) lanes.push(toTitle);

  const gap = lanes.length > 1 ? Math.min(LANE_GAP, (LAST_LANE - FIRST_LANE) / (lanes.length - 1)) : 0;
  lanes.forEach((group, i) => {
    const laneX = positions[focusedId].x - FIRST_LANE - i * gap;
    // targetOffset 0 : arrivée au milieu du titre.
    group.forEach((c) => routes.set(c.key, { fromSide: "left", toSide: "left", midRatio: 0.5, targetOffset: 0, laneX }));
  });
  return routes;
}
