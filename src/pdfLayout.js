// Calculs de mise en page du PDF (fonctions pures : ni jsPDF, ni écran).
// Toutes les mesures sont en pixels, comme à l'écran.
import { CARD_W, HEADER_H, ROW_H } from "./constants.js";
import { cardHeight } from "./layout.js";
import { tablesBounds } from "./zoom.js";

export const PDF_MARGIN = 40;
export const PDF_TITLE_H = 70;
export const PDF_MIN_WIDTH = 700;
export const PDF_LIST_COLUMNS = 4;
export const PDF_LIST_GAP = 24;
export const PDF_LIST_PAGE_H = 1200;
// Largeur des blocs de la liste des champs (plus large que les cartes).
export const PDF_LIST_CARD_W = 300;

const FILE_PREFIX = "modele-de-donnees";
const FILE_NAME_MAX = 40;
const ELLIPSIS = "…";

// Caractères de Windows-1252 situés entre 0x80 et 0x9F (hors Latin-1).
const CP1252_EXTRA = new Set(
  "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ".split("")
);

// PDF du focus : faut-il des pages de liste des champs ? Oui si une table a des
// champs masqués. Sans table choisie : toujours oui (le PDF du modèle entier,
// lui, dessine toujours la liste sans appeler cette fonction).
export function needsFieldList(tables, focusedId) {
  if (!focusedId) return true;
  return tables.some((t) => t.hiddenFieldCount > 0);
}

// Page 1 : taille de la page et décalage à ajouter aux positions des tables.
export function schemaPageLayout(tables, positions) {
  const bounds = tablesBounds(tables, positions, CARD_W, cardHeight);
  const offsetX = PDF_MARGIN - bounds.minX;
  const offsetY = PDF_MARGIN + PDF_TITLE_H - bounds.minY;
  const width = Math.max(PDF_MIN_WIDTH, bounds.maxX + offsetX + PDF_MARGIN);
  const height = bounds.maxY + offsetY + PDF_MARGIN;
  return { width, height, offsetX, offsetY };
}

// Pages suivantes : toutes les tables, tous les champs, en colonnes.
// Renvoie [{ width, height, blocks: [{ tableId, x, y, from, to, isContinuation }] }].
export function fieldListPages(tables) {
  const width =
    2 * PDF_MARGIN + PDF_LIST_COLUMNS * PDF_LIST_CARD_W + (PDF_LIST_COLUMNS - 1) * PDF_LIST_GAP;
  const top = PDF_MARGIN + PDF_TITLE_H;
  // Hauteur disponible dans une colonne.
  const colH = PDF_LIST_PAGE_H - PDF_MARGIN - top;
  // Nombre de champs d'un bloc de continuation qui remplit une colonne vide.
  const rowsPerColumn = Math.max(1, Math.floor((colH - HEADER_H) / ROW_H));

  const pages = [];
  let page = null;
  let col = 0; // colonne courante
  let used = 0; // hauteur déjà occupée dans la colonne courante

  // Passe à la colonne suivante (et à une nouvelle page après la dernière).
  const nextColumn = () => {
    col += 1;
    used = 0;
    if (col >= PDF_LIST_COLUMNS) {
      col = 0;
      page = null;
    }
  };

  // Ajoute un bloc dans la colonne courante.
  const place = (tableId, from, to, isContinuation) => {
    if (!page) {
      page = { width, height: PDF_LIST_PAGE_H, blocks: [], bottom: top };
      pages.push(page);
    }
    const y = top + used + (used > 0 ? PDF_LIST_GAP : 0);
    const x = PDF_MARGIN + col * (PDF_LIST_CARD_W + PDF_LIST_GAP);
    const h = HEADER_H + (to - from) * ROW_H;
    page.blocks.push({ tableId, x, y, from, to, isContinuation });
    page.bottom = Math.max(page.bottom, y + h);
    used = y - top + h;
  };

  tables.forEach((table) => {
    const count = table.fields.length;
    const fullH = HEADER_H + count * ROW_H;

    if (fullH <= colH) {
      // Tient dans une colonne : jamais coupée.
      const needed = used + (used > 0 ? PDF_LIST_GAP : 0) + fullH;
      if (used > 0 && needed > colH) nextColumn();
      place(table.id, 0, count, false);
      return;
    }

    // Trop haute pour une colonne : on part d'une colonne vide.
    if (used > 0) nextColumn();
    let from = 0;
    while (from < count) {
      const to = Math.min(count, from + rowsPerColumn);
      place(table.id, from, to, from > 0);
      from = to;
      if (from < count) nextColumn();
    }
  });

  // Dernière page : hauteur réduite à son contenu.
  if (pages.length > 0) {
    const last = pages[pages.length - 1];
    last.height = last.bottom + PDF_MARGIN;
  }
  return pages.map((p) => ({ width: p.width, height: p.height, blocks: p.blocks }));
}

// Convertit un tracé SVG (M, L, Q en absolu) en opérations pour doc.path de jsPDF.
// Une courbe Q (contrôle C) devient une cubique : P + 2/3 (C - P) et E + 2/3 (C - E).
export function svgPathToPdfOps(d) {
  const tokens = String(d).match(/[MLQ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [];
  const ops = [];
  let cmd = null;
  let nums = [];
  let px = 0; // point courant
  let py = 0;
  const K = 2 / 3;

  // Applique la commande dès qu'on a ses nombres.
  const flush = () => {
    if (cmd === "M" && nums.length === 2) {
      ops.push({ op: "m", c: [nums[0], nums[1]] });
      [px, py] = nums;
    } else if (cmd === "L" && nums.length === 2) {
      ops.push({ op: "l", c: [nums[0], nums[1]] });
      [px, py] = nums;
    } else if (cmd === "Q" && nums.length === 4) {
      const [cx, cy, ex, ey] = nums;
      ops.push({
        op: "c",
        c: [px + K * (cx - px), py + K * (cy - py), ex + K * (cx - ex), ey + K * (cy - ey), ex, ey],
      });
      px = ex;
      py = ey;
    } else {
      return;
    }
    nums = [];
  };

  for (const token of tokens) {
    if (/^[MLQ]$/i.test(token)) {
      cmd = token.toUpperCase();
      nums = [];
    } else if (cmd) {
      nums.push(Number(token));
      flush();
    }
  }
  return ops;
}

// Deux chiffres (ex. 3 -> "03").
export function pad2(n) {
  return String(n).padStart(2, "0");
}

// Nom du fichier PDF (date locale, nom de table simplifié).
export function pdfFileName(focusedId, date) {
  const day = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  let part = "complet";
  if (focusedId) {
    const slug = String(focusedId)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "") // retire les accents
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, FILE_NAME_MAX)
      .replace(/-+$/g, "");
    part = slug || "table";
  }
  return `${FILE_PREFIX}_${part}_${day}.pdf`;
}

// Texte compatible avec les polices du PDF (Windows-1252) ; le reste devient « ? ».
export function toPdfText(text) {
  let out = "";
  for (const ch of String(text).normalize("NFC")) {
    const code = ch.codePointAt(0);
    const ok =
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      CP1252_EXTRA.has(ch);
    out += ok ? ch : "?";
  }
  return out;
}

// Texte raccourci pour tenir dans maxWidth : le plus long début suivi de « … ».
export function truncateToWidth(text, maxWidth, measure) {
  if (measure(text) <= maxWidth) return text;
  const chars = Array.from(text);
  // Recherche du plus grand début qui tient (la largeur croît avec la longueur).
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(chars.slice(0, mid).join("") + ELLIPSIS) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return chars.slice(0, low).join("") + ELLIPSIS;
}
