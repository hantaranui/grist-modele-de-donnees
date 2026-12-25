// PDF du modèle entier : tables résumées, rangées en lignes et en colonnes.
// Les liaisons passent dans des couloirs entre les cartes, jamais dessous.
// Fonctions pures : ni jsPDF, ni écran.
import { CARD_W, HEADER_H, ROW_H } from "./constants.js";
import { cardHeight } from "./layout.js";

const LANE_GAP = 9; // écart entre deux voies d'un couloir
const GUTTER_PAD = 22; // marge de chaque côté d'un couloir
const ARROW_ROOM = 16; // place pour les pointes de flèche
const MIN_ROW_GAP = 44; // écart minimal entre deux lignes de tables
const EMPTY_GUTTER = 24; // largeur d'un couloir sans liaison

// Tables réduites à leurs champs de liaison (avec hiddenFieldCount et totalFieldCount).
export function overviewTables(tables, connections) {
  const kept = new Map(tables.map((t) => [t.id, new Set()]));
  connections.forEach((c) => {
    kept.get(c.from)?.add(c.fieldIndex);
    if (c.bidirectional) kept.get(c.to)?.add(c.toFieldIndex);
  });
  return tables.map((t) => {
    const fields = t.fields.filter((_, i) => kept.get(t.id).has(i));
    const hiddenFieldCount = t.fields.length - fields.length;
    if (hiddenFieldCount === 0) return t;
    return { ...t, fields, hiddenFieldCount, totalFieldCount: t.fields.length };
  });
}

// Ordre des tables : on échange deux tables tant que cela rapproche les tables liées.
function orderTables(tables, links, cols) {
  const neighbors = new Map(tables.map((t) => [t.id, []]));
  links.forEach((l) => {
    neighbors.get(l.from).push(l.to);
    neighbors.get(l.to).push(l.from);
  });
  const linked = tables.map((t) => t.id).filter((id) => neighbors.get(id).length > 0);
  const isolated = tables.map((t) => t.id).filter((id) => neighbors.get(id).length === 0);
  const slotOf = new Map(linked.map((id, i) => [id, i]));
  const distance = (i, j) =>
    Math.abs((i % cols) - (j % cols)) + 1.3 * Math.abs(Math.floor(i / cols) - Math.floor(j / cols));
  // Longueur des liaisons de id placé en slot, si other était placé en otherSlot.
  const cost = (id, slot, other, otherSlot) =>
    neighbors.get(id).reduce((sum, n) => sum + distance(slot, n === other ? otherSlot : slotOf.get(n)), 0);

  for (let round = 0; round < 60; round++) {
    let changed = false;
    for (let i = 0; i < linked.length; i++) {
      for (let j = i + 1; j < linked.length; j++) {
        const a = linked[i];
        const b = linked[j];
        const before = cost(a, i, b, j) + cost(b, j, a, i);
        const after = cost(a, j, b, i) + cost(b, i, a, j);
        if (after < before - 1e-9) {
          linked[i] = b;
          linked[j] = a;
          slotOf.set(b, i);
          slotOf.set(a, j);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return { linked, isolated };
}

// Voies d'un couloir : une par table visée, réutilisée si les tronçons sont séparés.
function assignLanes(spans) {
  const byTarget = new Map();
  spans.forEach(({ target, start, end }) => {
    const span = byTarget.get(target);
    if (!span) byTarget.set(target, { target, start, end });
    else {
      span.start = Math.min(span.start, start);
      span.end = Math.max(span.end, end);
    }
  });
  const laneOf = new Map();
  const laneEnds = [];
  [...byTarget.values()]
    .sort((p, q) => p.start - q.start || (p.target < q.target ? -1 : 1))
    .forEach((span) => {
      let lane = laneEnds.findIndex((end) => end < span.start - 10);
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = span.end;
      laneOf.set(span.target, lane);
    });
  return { laneOf, count: laneEnds.length };
}

// Place les tables sur cols colonnes et trace les liaisons.
// Renvoie { positions, wires: [{ key, from, to, points: [[x, y], ...] }], width, height }.
export function layoutFullSchema(tables, connections, cols) {
  const links = connections.filter((c) => c.from !== c.to); // table liée à elle-même : pas de trait
  const { linked, isolated } = orderTables(tables, links, cols);
  const cellOf = new Map();
  linked.forEach((id, i) => cellOf.set(id, { col: i % cols, row: Math.floor(i / cols) }));
  const linkedRows = Math.ceil(linked.length / cols);
  isolated.forEach((id, i) => cellOf.set(id, { col: i % cols, row: linkedRows + Math.floor(i / cols) }));
  const rows = linkedRows + Math.ceil(isolated.length / cols);
  const rowHeights = new Array(rows).fill(0);
  tables.forEach((t) => {
    const { row } = cellOf.get(t.id);
    rowHeights[row] = Math.max(rowHeights[row], cardHeight(t));
  });

  // Couloirs utilisés par chaque liaison : vertical i = à gauche de la colonne i,
  // horizontal i = au-dessus de la ligne i.
  const routes = links.map((link) => {
    const s = cellOf.get(link.from);
    const t = cellOf.get(link.to);
    const exit = t.col < s.col ? s.col : s.col + 1;
    const entry = t.col > s.col ? t.col : t.col + 1;
    const direct = exit === entry;
    let corridor = null;
    if (!direct) corridor = t.row > s.row ? t.row : t.row < s.row ? t.row + 1 : s.row;
    return { link, s, t, exit, entry, direct, corridor, fieldY: HEADER_H + link.fieldIndex * ROW_H + ROW_H / 2 };
  });

  // Tronçons de chaque couloir, dans un repère simplifié (10000 par ligne).
  const vertical = Array.from({ length: cols + 1 }, () => []);
  const horizontal = Array.from({ length: rows + 1 }, () => []);
  const span = (target, p, q) => ({ target, start: Math.min(p, q), end: Math.max(p, q) });
  routes.forEach((r) => {
    const target = r.link.to;
    const y0 = r.s.row * 10000 + r.fieldY;
    const y1 = r.t.row * 10000 + HEADER_H / 2;
    if (r.direct) {
      vertical[r.exit].push(span(target, y0, y1));
      return;
    }
    const yc = r.corridor * 10000 - 3000;
    vertical[r.exit].push(span(target, y0, yc));
    vertical[r.entry].push(span(target, y1, yc));
    horizontal[r.corridor].push(span(target, r.exit * 1000, r.entry * 1000));
  });
  const vLanes = vertical.map(assignLanes);
  const hLanes = horizontal.map(assignLanes);

  // Dimensions réelles.
  const gutterW = vLanes.map((l) => (l.count ? 2 * GUTTER_PAD + ARROW_ROOM + (l.count - 1) * LANE_GAP : EMPTY_GUTTER));
  const gutterH = hLanes.map((l, i) =>
    Math.max(i === 0 || i === rows ? 0 : MIN_ROW_GAP, l.count ? 2 * GUTTER_PAD + (l.count - 1) * LANE_GAP : 0)
  );
  const colX = [];
  const gutterX = [];
  let x = 0;
  for (let c = 0; c < cols; c++) {
    gutterX[c] = x;
    x += gutterW[c];
    colX[c] = x;
    x += CARD_W;
  }
  gutterX[cols] = x;
  const rowY = [];
  const gutterY = [];
  let y = 0;
  for (let r = 0; r < rows; r++) {
    gutterY[r] = y;
    y += gutterH[r];
    rowY[r] = y;
    y += rowHeights[r];
  }
  gutterY[rows] = y;

  const positions = {};
  tables.forEach((t) => {
    const { col, row } = cellOf.get(t.id);
    positions[t.id] = { x: colX[col], y: rowY[row] };
  });

  const wires = routes.map((r) => {
    const { from, to, key } = r.link;
    const source = positions[from];
    const target = positions[to];
    const exitsRight = r.exit > r.s.col;
    const entersRight = r.entry > r.t.col;
    const laneX = (g) => gutterX[g] + GUTTER_PAD + ARROW_ROOM / 2 + vLanes[g].laneOf.get(to) * LANE_GAP;
    // Petits décalages : deux cartes face à face n'ont jamais leurs traits à la même hauteur.
    const x0 = exitsRight ? source.x + CARD_W : source.x;
    const y0 = source.y + r.fieldY + (exitsRight ? -3 : 3);
    const x1 = entersRight ? target.x + CARD_W : target.x;
    const y1 = target.y + HEADER_H / 2 + (entersRight ? -6 : 6);
    if (r.direct) {
      const lx = laneX(r.exit);
      return { key, from, to, points: [[x0, y0], [lx, y0], [lx, y1], [x1, y1]] };
    }
    const cy = gutterY[r.corridor] + GUTTER_PAD + hLanes[r.corridor].laneOf.get(to) * LANE_GAP;
    const a = laneX(r.exit);
    const b = laneX(r.entry);
    return { key, from, to, points: [[x0, y0], [a, y0], [a, cy], [b, cy], [b, y1], [x1, y1]] };
  });

  return { positions, wires, width: x + gutterW[cols], height: y + gutterH[rows] };
}

// Essaie plusieurs nombres de colonnes : liaisons courtes et page plutôt en largeur.
export function fullSchemaLayout(tables, connections) {
  let best = null;
  for (let wanted = 4; wanted <= 8; wanted++) {
    const cols = Math.max(1, Math.min(wanted, tables.length));
    const layout = layoutFullSchema(tables, connections, cols);
    const length = layout.wires.reduce(
      (sum, w) =>
        sum +
        w.points.slice(1).reduce((s, p, i) => s + Math.abs(p[0] - w.points[i][0]) + Math.abs(p[1] - w.points[i][1]), 0),
      1
    );
    const score = length * (1 + Math.abs(Math.log(layout.width / Math.max(1, layout.height) / 1.4)));
    if (!best || score < best.score) best = { score, layout };
    if (cols < wanted) break;
  }
  return best.layout;
}

// Tracé SVG (M, L, Q) d'une ligne brisée, avec des coins arrondis.
export function roundedPath(points, radius = 6) {
  const [first, ...rest] = points;
  let d = `M ${first[0]} ${first[1]}`;
  rest.forEach((p, i) => {
    const next = rest[i + 1];
    if (!next) {
      d += ` L ${p[0]} ${p[1]}`;
      return;
    }
    const prev = points[i];
    const inLen = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    const outLen = Math.hypot(next[0] - p[0], next[1] - p[1]);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    if (r < 0.5) {
      d += ` L ${p[0]} ${p[1]}`;
      return;
    }
    const ax = p[0] - ((p[0] - prev[0]) / inLen) * r;
    const ay = p[1] - ((p[1] - prev[1]) / inLen) * r;
    const bx = p[0] + ((next[0] - p[0]) / outLen) * r;
    const by = p[1] + ((next[1] - p[1]) / outLen) * r;
    d += ` L ${ax} ${ay} Q ${p[0]} ${p[1]} ${bx} ${by}`;
  });
  return d;
}
