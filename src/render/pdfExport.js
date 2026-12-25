// Téléchargement en PDF (jsPDF) : schéma du mode focus, ou modèle entier.
// Tout se passe dans le navigateur : rien n'est envoyé sur internet.
// Les calculs de mise en page (tailles, positions, noms) viennent de
// src/pdfLayout.js ; ici, on ne fait que dessiner.
import { jsPDF } from "jspdf";
import { HEADER_H, ROW_H, CARD_W, TYPE_LABELS } from "../constants.js";
import { computeWirePaths } from "./wires.js";
import { summaryRowText } from "./cards.js";
import {
  PDF_MARGIN,
  PDF_TITLE_H,
  PDF_MIN_WIDTH,
  PDF_LIST_CARD_W,
  needsFieldList,
  schemaPageLayout,
  fieldListPages,
  svgPathToPdfOps,
  pdfFileName,
  pad2,
  toPdfText,
  truncateToWidth
} from "../pdfLayout.js";
import { buildConnections } from "../data/connections.js";
import { overviewTables, fullSchemaLayout, roundedPath } from "../pdfFull.js";

// Couleurs du PDF : toujours celles du thème clair de src/style.css,
// même si le widget est en thème sombre (une page imprimée reste claire).
const COLORS = {
  text: "#16264C", // --text
  muted: "#575B65", // --text-muted
  cardBorder: "#85888F", // --border-strong
  line: "#DCDCE0", // --border
  headerFill: "#CBD9F4", // --header-tint (en-tête des tables)
  chosenFill: "#F2B90C", // --focus-accent (en-tête de la table choisie)
  chosen: "#8A6100", // --focus-line (contour de la table choisie)
  formula: "#7A3E9D", // --formula
  link: "#3D5A9E", // --accent-strong (liaisons et références)
  white: "#FFFFFF" // --surface
};

// Modèle entier : une couleur par table visée, pour suivre les traits.
const TARGET_COLORS = [
  "#3D5A9E",
  "#96450A",
  "#3F7A5A",
  "#A03C78",
  "#1F7A8C",
  "#7A3E9D",
  "#C0283F",
  "#6E6A12",
  "#6B5FA8",
  "#53648A"
];

// Épaisseurs de trait (en px).
const WIRE_WIDTH = 1.6;
const CHOSEN_BORDER_WIDTH = 1.5;
const CARD_BORDER_WIDTH = 1;
const LINE_WIDTH = 0.5;
const ARROW_WIDTH = 1;

// Mesures de dessin (en px).
const CARD_RADIUS = 8;
const SIDE_PAD = 12; // marge à gauche et à droite dans une carte
const GAP = 6; // petit espace entre deux textes
const ARROW_LEN = 7; // longueur de la flèche des références
const ARROW_HEAD = 2.5; // demi-hauteur de la pointe de la flèche
const TIP_LEN = 7; // longueur de la pointe au bout d'une liaison (modèle entier)
const TIP_HALF = 4; // demi-hauteur de cette pointe
const RIGHT_MAX_RATIO = 0.4; // part maximale de la largeur pour le type ou la table visée

// Polices et tailles.
const TITLE_SIZE = 18;
const SUBTITLE_SIZE = 9;
const TABLE_NAME_SIZE = 9.5;
const COUNT_SIZE = 8;
const FIELD_NAME_SIZE = 8.5;
const RIGHT_TEXT_SIZE = 7.5;
const TITLE_BASELINE = PDF_MARGIN + 20;
const SUBTITLE_BASELINE = PDF_MARGIN + 40;

// Date lisible : jj/mm/aaaa.
function formatDate(date) {
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`;
}

// Orientation d'une page selon sa forme.
function orientationOf(width, height) {
  return width > height ? "landscape" : "portrait";
}

// Règle la police, puis écrit le texte (après toPdfText), raccourci si besoin.
// align : "left" (x = début du texte) ou "right" (x = fin du texte).
// Renvoie le texte réellement écrit.
function drawText(doc, text, x, y, { font = "helvetica", style = "normal", size, color, maxWidth, align = "left" }) {
  doc.setFont(font, style);
  doc.setFontSize(size);
  doc.setTextColor(color);
  let safe = toPdfText(text);
  if (maxWidth !== undefined) safe = truncateToWidth(safe, Math.max(0, maxWidth), (s) => doc.getTextWidth(s));
  doc.text(safe, x, y, { align, baseline: "middle" });
  return safe;
}

// Largeur d'un texte dans une police donnée.
function measure(doc, text, font, style, size) {
  doc.setFont(font, style);
  doc.setFontSize(size);
  return doc.getTextWidth(toPdfText(text));
}

// Petite flèche dessinée avec trois traits (les polices du PDF n'ont pas « → »).
function drawArrow(doc, x, cy) {
  doc.setDrawColor(COLORS.link);
  doc.setLineWidth(ARROW_WIDTH);
  doc.line(x, cy, x + ARROW_LEN, cy);
  doc.line(x + ARROW_LEN, cy, x + ARROW_LEN - ARROW_HEAD, cy - ARROW_HEAD);
  doc.line(x + ARROW_LEN, cy, x + ARROW_LEN - ARROW_HEAD, cy + ARROW_HEAD);
}

// Une ligne de champ : nom à gauche ; à droite « fx » puis le type
// (ou, pour une référence, une flèche et le nom de la table visée).
function drawFieldRow(doc, field, x, rowTop, width) {
  const cy = rowTop + ROW_H / 2;
  const right = x + width - SIDE_PAD;
  const rightMax = width * RIGHT_MAX_RATIO;
  const isRef = field.type === "ref" || field.type === "reflist";

  // 1) Élément tout à droite : type, ou table visée (en bleu) avec sa flèche.
  let leftEdge = right; // limite gauche de ce qui est déjà placé à droite
  if (isRef && field.ref) {
    const target = drawText(doc, field.ref, right, cy, {
      size: RIGHT_TEXT_SIZE,
      // Une référence cassée n'est pas en bleu : la table n'existe plus.
      color: field.brokenRef ? COLORS.muted : COLORS.link,
      maxWidth: rightMax - ARROW_LEN - GAP,
      align: "right"
    });
    leftEdge = right - measure(doc, target, "helvetica", "normal", RIGHT_TEXT_SIZE);
    if (!field.brokenRef) {
      drawArrow(doc, leftEdge - GAP - ARROW_LEN, cy);
      leftEdge -= GAP + ARROW_LEN;
    }
  } else {
    const label = TYPE_LABELS[field.type] || field.type || "";
    const written = drawText(doc, label, right, cy, {
      size: RIGHT_TEXT_SIZE,
      color: COLORS.muted,
      maxWidth: rightMax,
      align: "right"
    });
    leftEdge = right - measure(doc, written, "helvetica", "normal", RIGHT_TEXT_SIZE);
  }

  // 2) « fx » pour une formule, avant le type.
  if (field.formula) {
    const fxW = measure(doc, "fx", "helvetica", "bolditalic", RIGHT_TEXT_SIZE);
    drawText(doc, "fx", leftEdge - GAP, cy, {
      style: "bolditalic",
      size: RIGHT_TEXT_SIZE,
      color: COLORS.formula,
      align: "right"
    });
    leftEdge -= GAP + fxW;
  }

  // 3) Nom du champ : toute la place libre qui reste.
  drawText(doc, field.name, x + SIDE_PAD, cy, {
    font: "courier",
    size: FIELD_NAME_SIZE,
    color: COLORS.text,
    maxWidth: leftEdge - GAP - (x + SIDE_PAD)
  });
}

// Dessine une carte (ou un bloc de la liste) : fond, en-tête, lignes, bord.
// options : { width, from, to, isChosen, nameSuffix, showSummary, count }
function drawCard(doc, table, x, y, options) {
  const { width, isChosen = false, nameSuffix = "", showSummary = false } = options;
  const from = options.from ?? 0;
  const to = options.to ?? table.fields.length;
  const rows = table.fields.slice(from, to);
  const summary = showSummary && table.hiddenFieldCount > 0 ? summaryRowText(table) : "";
  const height = HEADER_H + (rows.length + (summary ? 1 : 0)) * ROW_H;
  const count = options.count ?? table.totalFieldCount ?? table.fields.length;

  // Fond blanc.
  doc.setFillColor(COLORS.white);
  doc.roundedRect(x, y, width, height, CARD_RADIUS, CARD_RADIUS, "F");

  // En-tête coloré (doré si la table est choisie, bleu pâle sinon) :
  // rectangle découpé par les coins arrondis de la carte.
  doc.saveGraphicsState();
  doc.roundedRect(x, y, width, height, CARD_RADIUS, CARD_RADIUS, null);
  doc.clip();
  doc.discardPath();
  doc.setFillColor(isChosen ? COLORS.chosenFill : COLORS.headerFill);
  doc.rect(x, y, width, HEADER_H, "F");
  doc.restoreGraphicsState();

  // Traits fins : sous l'en-tête et entre les lignes.
  doc.setDrawColor(COLORS.line);
  doc.setLineWidth(LINE_WIDTH);
  const lineCount = rows.length + (summary ? 1 : 0);
  for (let i = 0; i < lineCount; i += 1) {
    const lineY = y + HEADER_H + i * ROW_H;
    doc.line(x, lineY, x + width, lineY);
  }

  // En-tête : nom de la table (à gauche), nombre de champs (à droite).
  const headerCy = y + HEADER_H / 2;
  const countText = String(count);
  const countW = measure(doc, countText, "helvetica", "normal", COUNT_SIZE);
  drawText(doc, countText, x + width - SIDE_PAD, headerCy, {
    size: COUNT_SIZE,
    color: COLORS.text, // le gris serait trop pâle sur l'en-tête coloré
    align: "right"
  });
  drawText(doc, `${table.id}${nameSuffix}`, x + SIDE_PAD, headerCy, {
    font: "courier",
    style: "bold",
    size: TABLE_NAME_SIZE,
    color: COLORS.text,
    maxWidth: width - 2 * SIDE_PAD - countW - GAP
  });

  // Lignes de champs.
  rows.forEach((field, i) => drawFieldRow(doc, field, x, y + HEADER_H + i * ROW_H, width));

  // Dernière ligne d'une table résumée : « + n autres champs » ou « n champs ».
  if (summary) {
    drawText(doc, summary, x + SIDE_PAD, y + HEADER_H + rows.length * ROW_H + ROW_H / 2, {
      size: COUNT_SIZE,
      color: COLORS.muted,
      maxWidth: width - 2 * SIDE_PAD
    });
  }

  // Bord de la carte, dessiné en dernier pour rester net (plus épais et doré foncé si choisie).
  doc.setDrawColor(isChosen ? COLORS.chosen : COLORS.cardBorder);
  doc.setLineWidth(isChosen ? CHOSEN_BORDER_WIDTH : CARD_BORDER_WIDTH);
  doc.roundedRect(x, y, width, height, CARD_RADIUS, CARD_RADIUS, "S");
}

// Titre et sous-titre en haut d'une page.
function drawTitles(doc, title, subtitle, pageWidth) {
  const maxWidth = pageWidth - 2 * PDF_MARGIN;
  drawText(doc, title, PDF_MARGIN, TITLE_BASELINE, {
    style: "bold",
    size: TITLE_SIZE,
    color: COLORS.text,
    maxWidth
  });
  drawText(doc, subtitle, PDF_MARGIN, SUBTITLE_BASELINE, {
    size: SUBTITLE_SIZE,
    color: COLORS.muted,
    maxWidth
  });
}

// Pages « Tables et champs » : toutes les tables reçues, avec tous leurs champs.
function drawFieldListPages(doc, orderedTables, focusedId = null) {
  const byId = new Map(orderedTables.map((t) => [t.id, t]));
  const pages = fieldListPages(orderedTables);

  pages.forEach((page, index) => {
    doc.addPage([page.width, page.height], orientationOf(page.width, page.height));
    drawTitles(doc, "Tables et champs", `Page ${index + 1} sur ${pages.length}`, page.width);
    page.blocks.forEach((block) => {
      const table = byId.get(block.tableId);
      drawCard(doc, table, block.x, block.y, {
        width: PDF_LIST_CARD_W,
        from: block.from,
        to: block.to,
        isChosen: block.tableId === focusedId,
        nameSuffix: block.isContinuation ? " (suite)" : "",
        // Le nombre de champs de la liste est le total de la vraie table.
        count: table.fields.length
      });
    });
  });
}

// Crée le PDF du mode focus et le télécharge. Renvoie le nom du fichier.
// - shownTables : tables affichées à l'écran (résumées ou dépliées)
// - fullTables : les vraies tables complètes du focus (tous les champs)
// - connections : liaisons des tables affichées
// - positions : positions du focus (celles de l'écran)
// - routes : résultat de focusWireRoutes (côtés et voies des liaisons)
// - focusedId : table choisie ; date : objet Date du jour
// Une erreur est lancée telle quelle : l'appelant affiche le message.
export function exportFocusPdf({ shownTables, fullTables, connections, positions, routes, focusedId, date }) {
  // Page 1 : le schéma, décalé pour laisser la place au titre.
  const layout = schemaPageLayout(shownTables, positions);
  const doc = new jsPDF({
    unit: "px",
    hotfixes: ["px_scaling"],
    compress: true,
    format: [layout.width, layout.height],
    orientation: orientationOf(layout.width, layout.height)
  });

  drawTitles(
    doc,
    `Modèle de données — Focus : ${focusedId}`,
    `${shownTables.length} table${shownTables.length > 1 ? "s" : ""} · Généré le ${formatDate(date)}`,
    layout.width
  );

  // Positions décalées : ce sont celles de la page, pas celles de l'écran.
  const shifted = {};
  shownTables.forEach((t) => {
    const p = positions[t.id];
    shifted[t.id] = { x: p.x + layout.offsetX, y: p.y + layout.offsetY };
  });

  // Liaisons de la table choisie seulement, dessinées avant les cartes.
  const focusedConnections = connections.filter((c) => c.from === focusedId || c.to === focusedId);
  doc.setDrawColor(COLORS.link);
  doc.setLineWidth(WIRE_WIDTH);
  computeWirePaths(focusedConnections, shifted, routes).forEach(({ d }) => {
    doc.path(svgPathToPdfOps(d));
    doc.stroke();
  });

  shownTables.forEach((t) => {
    drawCard(doc, t, shifted[t.id].x, shifted[t.id].y, {
      width: CARD_W,
      isChosen: t.id === focusedId,
      showSummary: true
    });
  });

  // Pages suivantes : seulement si des champs sont masqués sur le schéma.
  if (needsFieldList(shownTables, focusedId)) {
    // La table choisie d'abord, puis les autres par ordre alphabétique.
    const chosen = fullTables.filter((t) => t.id === focusedId);
    const others = fullTables
      .filter((t) => t.id !== focusedId)
      .sort((a, b) => a.id.localeCompare(b.id, "fr"));
    const ordered = [...chosen, ...others];
    drawFieldListPages(doc, ordered, focusedId);
  }

  const fileName = pdfFileName(focusedId, date);
  doc.save(fileName);
  return fileName;
}

// « 1 table », « 3 tables ».
function countLabel(n, word) {
  return `${n} ${word}${n > 1 ? "s" : ""}`;
}

// Crée le PDF du modèle entier et le télécharge. Renvoie le nom du fichier.
// - tables : les vraies tables du document (sans les brouillons du mode édition)
// - date : objet Date du jour
// Page 1 : toutes les tables résumées et toutes les liaisons.
// Pages suivantes : toutes les tables avec tous leurs champs.
export function exportFullPdf({ tables, date }) {
  const connections = buildConnections(tables);
  const shown = overviewTables(tables, connections);
  // Les numéros de champs ont changé : on recalcule les liaisons sur les tables résumées.
  const { positions, wires, width, height } = fullSchemaLayout(shown, buildConnections(shown));

  // width et height comprennent les cartes et les couloirs des liaisons.
  const pageWidth = Math.max(PDF_MIN_WIDTH, width + 2 * PDF_MARGIN);
  const pageHeight = height + PDF_TITLE_H + 2 * PDF_MARGIN;
  const offsetX = PDF_MARGIN;
  const offsetY = PDF_MARGIN + PDF_TITLE_H;
  const doc = new jsPDF({
    unit: "px",
    hotfixes: ["px_scaling"],
    compress: true,
    format: [pageWidth, pageHeight],
    orientation: orientationOf(pageWidth, pageHeight)
  });

  const fieldCount = tables.reduce((n, t) => n + t.fields.length, 0);
  drawTitles(
    doc,
    "Modèle de données complet",
    [
      countLabel(tables.length, "table"),
      countLabel(fieldCount, "champ"),
      countLabel(connections.length, "liaison"),
      `Généré le ${formatDate(date)}`
    ].join(" · "),
    pageWidth
  );

  // Liaisons d'abord, cartes ensuite.
  const targets = [...new Set(wires.map((w) => w.to))];
  wires.forEach((wire) => {
    const color = TARGET_COLORS[targets.indexOf(wire.to) % TARGET_COLORS.length];
    const points = wire.points.map(([x, y]) => [x + offsetX, y + offsetY]);
    doc.setDrawColor(color);
    doc.setLineWidth(WIRE_WIDTH);
    doc.path(svgPathToPdfOps(roundedPath(points)));
    doc.stroke();
    // Pointe de flèche contre la table visée.
    const [endX, endY] = points[points.length - 1];
    const back = endX > points[points.length - 2][0] ? -TIP_LEN : TIP_LEN;
    doc.setFillColor(color);
    doc.triangle(endX, endY, endX + back, endY - TIP_HALF, endX + back, endY + TIP_HALF, "F");
  });

  shown.forEach((t) => {
    drawCard(doc, t, positions[t.id].x + offsetX, positions[t.id].y + offsetY, {
      width: CARD_W,
      showSummary: true
    });
  });

  drawFieldListPages(doc, [...tables].sort((a, b) => a.id.localeCompare(b.id, "fr")));

  const fileName = pdfFileName(null, date);
  doc.save(fileName);
  return fileName;
}
