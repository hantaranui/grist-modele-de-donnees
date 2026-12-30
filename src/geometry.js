import { CARD_W, HEADER_H, ROW_H } from "./constants.js";

// side: "right" (par défaut, bord droit de la carte — champ source d'une
// liaison classique) ou "left" (bord gauche — utilisé pour cibler
// précisément le champ miroir d'une paire de références bidirectionnelles).
export function fieldAnchor(positions, tableId, fieldIdx, side = "right") {
  const pos = positions[tableId];
  const x = side === "left" ? pos.x : pos.x + CARD_W;
  return { x, y: pos.y + HEADER_H + fieldIdx * ROW_H + ROW_H / 2 };
}

// side: "left" (par défaut) ou "right" (bord droit de la carte).
export function tableAnchor(positions, tableId, offset = 0, side = "left") {
  const pos = positions[tableId];
  const x = side === "right" ? pos.x + CARD_W : pos.x;
  return { x, y: pos.y + HEADER_H / 2 + offset };
}

// Convertit une position souris écran (clientX/clientY) en coordonnées du
// canvas non zoomé — même formule que setZoomAround dans app/viewport.js, réutilisée
// ici pour tracer un trait de liaison qui suit la souris pendant le tracé.
export function canvasPointFromClient(clientX, clientY, rect, scrollLeft, scrollTop, zoom) {
  return {
    x: (scrollLeft + clientX - rect.left) / zoom,
    y: (scrollTop + clientY - rect.top) / zoom
  };
}

// Connecteur "elbow" (coudé) : horizontal - vertical - horizontal, avec des
// coins légèrement arrondis. Les deux extrémités (bord de champ, bord de
// table) sont toujours abordées à l'horizontale dans notre mise en page,
// donc un unique point milieu en X suffit à router le coude.
// midRatio : position du segment vertical entre a (0) et b (1).
export function elbowPath(a, b, cornerRadius = 8, midRatio = 0.5) {
  if (a.y === b.y) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;

  const midX = a.x + (b.x - a.x) * midRatio;
  const dirX = Math.sign(b.x - a.x) || 1;
  const dirY = Math.sign(b.y - a.y) || 1;
  const r = Math.min(cornerRadius, Math.abs(midX - a.x), Math.abs(b.x - midX), Math.abs(b.y - a.y) / 2);

  if (r < 1) return `M ${a.x} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${b.x} ${b.y}`;

  return [
    `M ${a.x} ${a.y}`,
    `L ${midX - dirX * r} ${a.y}`,
    `Q ${midX} ${a.y} ${midX} ${a.y + dirY * r}`,
    `L ${midX} ${b.y - dirY * r}`,
    `Q ${midX} ${b.y} ${midX + dirX * r} ${b.y}`,
    `L ${b.x} ${b.y}`
  ].join(" ");
}

// Marque de cardinalité façon "pied de corbeau" : un trait perpendiculaire
// pour "un", une fourche à deux branches pour "plusieurs". Dessinée juste
// avant le point d'ancrage, en remontant le fil vers l'autre extrémité.
export function cardinalityMarker(point, dirX, kind) {
  const { x, y } = point;
  if (kind === "many") {
    const backX = x - dirX * 10;
    return `M ${x} ${y} L ${backX} ${y - 6} M ${x} ${y} L ${backX} ${y + 6}`;
  }
  const tickX = x - dirX * 8;
  return `M ${tickX} ${y - 6} L ${tickX} ${y + 6}`;
}

// Compose le tracé complet d'une liaison : le fil + ses deux marques de
// cardinalité. Une Référence simple = "plusieurs lignes source pointent vers
// une ligne cible" (fourche côté source, trait côté cible) ; une Référence
// multiple, c'est l'inverse.
export function connectorPath(a, b, kind, midRatio = 0.5) {
  const dirX = Math.sign(b.x - a.x) || 1;
  const sourceKind = kind === "reflist" ? "one" : "many";
  const targetKind = kind === "reflist" ? "many" : "one";
  return [
    elbowPath(a, b, 8, midRatio),
    cardinalityMarker(a, dirX, sourceKind),
    cardinalityMarker(b, dirX, targetKind)
  ].join(" ");
}

// Téléphone : liaison entre deux cartes empilées. Elle sort à gauche de l'une,
// suit la voie verticale laneX, puis revient à gauche de l'autre. Seule la
// marque d'arrivée est dessinée.
export function lanePath(a, b, kind, laneX, cornerRadius = 8) {
  const dirY = Math.sign(b.y - a.y) || 1;
  const r = Math.min(cornerRadius, Math.abs(b.y - a.y) / 2, Math.abs(a.x - laneX));
  return [
    `M ${a.x} ${a.y}`,
    `L ${laneX + r} ${a.y}`,
    `Q ${laneX} ${a.y} ${laneX} ${a.y + dirY * r}`,
    `L ${laneX} ${b.y - dirY * r}`,
    `Q ${laneX} ${b.y} ${laneX + r} ${b.y}`,
    `L ${b.x} ${b.y}`,
    cardinalityMarker(b, 1, kind === "reflist" ? "many" : "one")
  ].join(" ");
}

// Hauteur (y) de l'extrémité d'une liaison sur une table donnée.
// - table source : la ligne du champ (fieldIndex) ;
// - table cible d'une liaison bidirectionnelle : la ligne du champ miroir
//   (toFieldIndex) ;
// - table cible d'une liaison simple : l'en-tête de la carte, décalé de
//   targetOffset.
function endpointY(positions, c, tableId, targetOffset) {
  if (c.from === tableId) return fieldAnchor(positions, c.from, c.fieldIndex).y;
  if (c.bidirectional) return fieldAnchor(positions, c.to, c.toFieldIndex).y;
  return tableAnchor(positions, c.to, targetOffset).y;
}

// Mode focus : écart minimal (px) entre deux extrémités, et décalages essayés
// dans l'ordre pour éviter que deux traits se superposent.
const WIRE_CLASH_PX = 6;
const WIRE_SHIFTS = [8, -8, 16, -16];

// Mode focus : pour chaque liaison de la table choisie, côtés des deux
// extrémités, position de la voie verticale (midRatio) et, pour les liaisons
// entrantes simples, point d'arrivée (targetOffset). Renvoie une Map :
// clé de la liaison -> { fromSide, toSide, midRatio, targetOffset? }.
// Les objets "connections" reçus ne sont jamais modifiés.
export function focusWireRoutes(connections, positions, focusedId) {
  const focusedPos = positions[focusedId];
  const routes = new Map();
  if (!focusedPos) return routes;

  // Liaisons à traiter, classées par côté de la table choisie.
  const bySide = { left: [], right: [] };
  connections.forEach((c) => {
    if (c.from === c.to) return; // liée à elle-même : tracé habituel
    if (c.from !== focusedId && c.to !== focusedId) return;
    const otherId = c.from === focusedId ? c.to : c.from;
    if (!positions[otherId]) return;
    const side = positions[otherId].x < focusedPos.x ? "left" : "right";
    bySide[side].push({ c, otherId, side });
  });

  Object.values(bySide).forEach((group) => {
    if (group.length === 0) return;

    // Étape 1 : hauteur de l'extrémité sur la table liée, tri de haut en bas.
    group.forEach((item) => {
      item.otherY = endpointY(positions, item.c, item.otherId, item.c.targetOffset ?? 0);
    });
    group.sort((a, b) => a.otherY - b.otherY || a.c.fieldIndex - b.c.fieldIndex);

    // Étape 2 : les points d'arrivée (targetOffset) des liaisons entrantes
    // simples sont triés du plus petit au plus grand, puis redonnés dans
    // l'ordre du tri : la liaison la plus haute arrive le plus haut.
    const incoming = group.filter((item) => item.c.to === focusedId && !item.c.bidirectional);
    const offsets = incoming.map((item) => item.c.targetOffset ?? 0).sort((a, b) => a - b);
    incoming.forEach((item, i) => {
      item.targetOffset = offsets[i];
    });

    // Étape 3 : hauteur de l'extrémité sur la table choisie.
    group.forEach((item) => {
      item.focusedY = endpointY(positions, item.c, focusedId, item.targetOffset ?? item.c.targetOffset ?? 0);
    });

    // Étape 3 bis : une liaison sortante simple dont l'arrivée est trop proche
    // (moins de WIRE_CLASH_PX) de l'extrémité d'une autre liaison sur la table
    // choisie est décalée. On garde le premier décalage sans conflit ; sinon
    // rien ne change.
    group.forEach((item) => {
      if (item.c.from !== focusedId || item.c.bidirectional) return;
      const clashes = (y) =>
        group.some((other) => other !== item && Math.abs(y - other.focusedY) < WIRE_CLASH_PX);
      if (!clashes(item.otherY)) return;
      const delta = WIRE_SHIFTS.find((d) => !clashes(item.otherY + d));
      if (delta === undefined) return;
      item.targetOffset = (item.c.targetOffset ?? 0) + delta;
      item.otherY += delta;
    });

    // Étape 4 : voies, de la plus proche à la plus lointaine de la table
    // choisie. D'abord les liaisons qui montent (dans l'ordre du tri), puis
    // celles qui descendent (dans l'ordre inverse).
    const up = group.filter((item) => item.otherY < item.focusedY);
    const down = group.filter((item) => !(item.otherY < item.focusedY)).reverse();
    const lanes = [...up, ...down];

    lanes.forEach((item, i) => {
      const { c, side } = item;
      const otherSide = side === "left" ? "right" : "left";
      const fromSide = c.from === focusedId ? side : otherSide;
      const toSide = c.to === focusedId ? side : otherSide;
      // Fraction de l'espace comptée depuis la table choisie.
      const fraction = (i + 1) / (lanes.length + 1);
      // midRatio se compte depuis le départ de la liaison.
      const midRatio = c.from === focusedId ? fraction : 1 - fraction;
      const route = { fromSide, toSide, midRatio };
      if (item.targetOffset !== undefined) route.targetOffset = item.targetOffset;
      routes.set(c.key, route);
    });
  });

  return routes;
}
