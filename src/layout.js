import { CARD_W, HEADER_H, ROW_H } from "./constants.js";

const GAP_X = 40;
const GAP_Y = 40;
const MAX_COLUMN_HEIGHT = 860;

// Marge de départ généreuse (plutôt que de coller les cartes au coin
// supérieur gauche) : ça laisse de la place pour glisser une carte vers le
// haut ou la gauche sans buter tout de suite sur la limite basse (0,0) du
// glisser-déposer.
const DEFAULT_MARGIN = 280;

// Mode focus : écart horizontal entre colonnes (laisse la place aux voies des
// liaisons) et grande marge de départ pour pouvoir centrer le schéma.
export const FOCUS_GAP_X = 120;
export const FOCUS_MARGIN = 1500;

export function cardHeight(table) {
  // Une ligne de plus pour « + n autres champs » quand des champs sont masqués.
  const summaryRow = table.hiddenFieldCount > 0 ? ROW_H : 0;
  return HEADER_H + table.fields.length * ROW_H + summaryRow;
}

// Mode focus : la table choisie au centre, ses tables liées réparties en une
// colonne à gauche et une colonne à droite. Renvoie { [id]: { x, y } }.
export function focusLayout(focusedTable, linkedTables, startX = FOCUS_MARGIN, startY = FOCUS_MARGIN) {
  // On ignore la table choisie si elle figure aussi dans les tables liées.
  const linked = linkedTables.filter((t) => t.id !== focusedTable.id);

  // Répartition : de la plus haute à la plus basse (égalité : ordre
  // alphabétique), chaque table va du côté le moins haut (égalité : gauche).
  const byHeight = [...linked].sort(
    (a, b) => cardHeight(b) - cardHeight(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
  const sideOf = new Map();
  let leftHeight = 0;
  let rightHeight = 0;
  byHeight.forEach((t) => {
    const h = cardHeight(t);
    if (leftHeight <= rightHeight) {
      sideOf.set(t.id, "left");
      leftHeight += h + GAP_Y;
    } else {
      sideOf.set(t.id, "right");
      rightHeight += h + GAP_Y;
    }
  });

  // Dans chaque colonne, on garde l'ordre reçu dans linkedTables.
  const leftTables = linked.filter((t) => sideOf.get(t.id) === "left");
  const rightTables = linked.filter((t) => sideOf.get(t.id) === "right");

  const positions = {};
  let x = startX;
  const placeColumn = (tables) => {
    let y = startY;
    tables.forEach((t) => {
      positions[t.id] = { x, y };
      y += cardHeight(t) + GAP_Y;
    });
  };

  // Une colonne vide ne prend pas de place.
  if (leftTables.length > 0) {
    placeColumn(leftTables);
    x += CARD_W + FOCUS_GAP_X;
  }
  positions[focusedTable.id] = { x, y: startY };
  x += CARD_W + FOCUS_GAP_X;
  placeColumn(rightTables); // colonne vide : rien n'est placé

  return positions;
}

// Recherche : range les tables trouvées en colonnes ; chacune va dans la
// colonne la moins haute (égalité : la plus à gauche). Renvoie { [id]: { x, y } }.
export function searchLayout(tables, startX = FOCUS_MARGIN, startY = FOCUS_MARGIN) {
  // Un peu plus de colonnes que de lignes, pour un ensemble plus large que haut.
  const columnCount = Math.min(tables.length, Math.ceil(Math.sqrt(tables.length * 1.5)));
  const bottoms = Array(columnCount).fill(startY); // prochain y libre par colonne
  const positions = {};
  tables.forEach((t) => {
    const column = bottoms.indexOf(Math.min(...bottoms));
    positions[t.id] = { x: startX + column * (CARD_W + FOCUS_GAP_X), y: bottoms[column] };
    bottoms[column] += cardHeight(t) + GAP_Y;
  });
  return positions;
}

// Décale de delta (en y) les autres tables placées plus bas que la table
// donnée et dont la largeur la chevauche. Renvoie de nouvelles positions
// (jamais négatives) ; les objets reçus ne sont pas modifiés.
export function shiftTablesBelow(positions, tableId, delta) {
  const ref = positions[tableId];
  const result = {};
  Object.entries(positions).forEach(([id, pos]) => {
    const moves =
      ref && id !== tableId && pos.y > ref.y && Math.abs(pos.x - ref.x) < CARD_W;
    result[id] = moves ? { ...pos, y: Math.max(0, pos.y + delta) } : { ...pos };
  });
  return result;
}

// Dispose les tables en colonnes (comme un mur de briques) : on empile dans la
// colonne courante tant que ça tient sous MAX_COLUMN_HEIGHT, puis on démarre
// une nouvelle colonne. Utilisé quand les tables n'ont pas de position propre
// (données lues depuis un vrai document Grist).
export function computeGridLayout(tables, startX = DEFAULT_MARGIN, startY = DEFAULT_MARGIN) {
  const positions = {};
  let x = startX;
  let y = startY;

  tables.forEach((table) => {
    const height = cardHeight(table);
    if (y > startY && y + height > MAX_COLUMN_HEIGHT) {
      x += CARD_W + GAP_X;
      y = startY;
    }
    positions[table.id] = { x, y };
    y += height + GAP_Y;
  });

  return positions;
}
