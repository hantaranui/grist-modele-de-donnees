import { describe, it, expect } from "vitest";
import { CARD_W, HEADER_H, ROW_H } from "../src/constants.js";
import { cardHeight } from "../src/layout.js";
import { connectorPath } from "../src/geometry.js";
import {
  PDF_MARGIN,
  PDF_TITLE_H,
  PDF_MIN_WIDTH,
  PDF_LIST_COLUMNS,
  PDF_LIST_GAP,
  PDF_LIST_CARD_W,
  PDF_LIST_PAGE_H,
  needsFieldList,
  schemaPageLayout,
  fieldListPages,
  svgPathToPdfOps,
  pdfFileName,
  toPdfText,
  truncateToWidth,
} from "../src/pdfLayout.js";

// Valeurs fictives uniquement.
function makeTable(id, fieldCount, extra = {}) {
  const fields = [];
  for (let i = 0; i < fieldCount; i++) fields.push({ id: `${id}_c${i}`, name: `c${i}` });
  return { id, name: id, fields, ...extra };
}

describe("needsFieldList", () => {
  it("demande la liste des champs quand il n'y a pas de focus", () => {
    const tables = [makeTable("A", 2), makeTable("B", 3)];
    expect(needsFieldList(tables, null)).toBe(true);
    expect(needsFieldList(tables, undefined)).toBe(true);
  });

  it("ne demande pas la liste avec un focus dont toutes les tables sont complètes", () => {
    const tables = [makeTable("A", 2), makeTable("B", 3, { hiddenFieldCount: 0 })];
    expect(needsFieldList(tables, "A")).toBe(false);
  });

  it("demande la liste avec un focus et une table résumée", () => {
    const tables = [makeTable("A", 2), makeTable("B", 3, { hiddenFieldCount: 4 })];
    expect(needsFieldList(tables, "A")).toBe(true);
  });

  it("ne demande pas la liste avec un focus et une table dépliée", () => {
    const tables = [
      makeTable("A", 2),
      makeTable("B", 8, { isExpanded: true, totalFieldCount: 8 }),
    ];
    expect(needsFieldList(tables, "A")).toBe(false);
  });
});

describe("schemaPageLayout", () => {
  it("garde toutes les cartes dans la page, marges comprises", () => {
    const tables = [makeTable("A", 3), makeTable("B", 10, { hiddenFieldCount: 2 }), makeTable("C", 1)];
    const positions = { A: { x: 0, y: 0 }, B: { x: 400, y: 50 }, C: { x: 900, y: 600 } };
    const { width, height, offsetX, offsetY } = schemaPageLayout(tables, positions);
    tables.forEach((t) => {
      const x = positions[t.id].x + offsetX;
      const y = positions[t.id].y + offsetY;
      expect(x).toBeGreaterThanOrEqual(PDF_MARGIN);
      expect(y).toBeGreaterThanOrEqual(PDF_MARGIN + PDF_TITLE_H);
      expect(x + CARD_W + PDF_MARGIN).toBeLessThanOrEqual(width);
      expect(y + cardHeight(t) + PDF_MARGIN).toBeLessThanOrEqual(height);
    });
  });

  it("respecte la largeur minimale pour un schéma étroit", () => {
    const tables = [makeTable("A", 2)];
    const { width } = schemaPageLayout(tables, { A: { x: 0, y: 0 } });
    expect(width).toBe(PDF_MIN_WIDTH);
  });

  it("fonctionne avec des positions loin de l'origine (1500, 1500)", () => {
    const tables = [makeTable("A", 4), makeTable("B", 2)];
    const positions = { A: { x: 1500, y: 1500 }, B: { x: 1900, y: 1600 } };
    const { width, height, offsetX, offsetY } = schemaPageLayout(tables, positions);
    expect(positions.A.x + offsetX).toBe(PDF_MARGIN);
    expect(positions.A.y + offsetY).toBe(PDF_MARGIN + PDF_TITLE_H);
    expect(positions.B.x + CARD_W + offsetX + PDF_MARGIN).toBeLessThanOrEqual(width);
    expect(positions.B.y + cardHeight(tables[1]) + offsetY + PDF_MARGIN).toBeLessThanOrEqual(height);
    // La page ne grandit pas avec la distance à l'origine.
    expect(height).toBeLessThan(1000);
  });

  it("ne modifie ni les tables ni les positions reçues", () => {
    const tables = [makeTable("A", 3), makeTable("B", 5)];
    const positions = { A: { x: 1500, y: 1500 }, B: { x: 1800, y: 1700 } };
    const tablesBefore = JSON.stringify(tables);
    const positionsBefore = JSON.stringify(positions);
    schemaPageLayout(tables, positions);
    expect(JSON.stringify(tables)).toBe(tablesBefore);
    expect(JSON.stringify(positions)).toBe(positionsBefore);
  });
});

// Vérifications communes aux pages de liste des champs.
function checkPages(tables, pages) {
  // Chaque champ apparaît une seule fois, dans l'ordre.
  const seen = {};
  pages.forEach((page) =>
    page.blocks.forEach((b) => {
      seen[b.tableId] = seen[b.tableId] || [];
      for (let i = b.from; i < b.to; i++) seen[b.tableId].push(i);
    })
  );
  tables.forEach((t) => {
    const expected = t.fields.map((_, i) => i);
    expect(seen[t.id] || []).toEqual(expected);
  });

  // Aucun bloc hors page, aucun chevauchement.
  pages.forEach((page) => {
    const rects = page.blocks.map((b) => ({
      x1: b.x,
      y1: b.y,
      x2: b.x + PDF_LIST_CARD_W,
      y2: b.y + HEADER_H + (b.to - b.from) * ROW_H,
    }));
    rects.forEach((r) => {
      expect(r.x1).toBeGreaterThanOrEqual(PDF_MARGIN);
      expect(r.y1).toBeGreaterThanOrEqual(PDF_MARGIN + PDF_TITLE_H);
      expect(r.x2 + PDF_MARGIN).toBeLessThanOrEqual(page.width);
      expect(r.y2 + PDF_MARGIN).toBeLessThanOrEqual(page.height);
    });
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const overlap = a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
        expect(overlap).toBe(false);
      }
    }
  });

  // L'ordre des tables est gardé (première apparition de chaque table).
  const order = [];
  pages.forEach((p) =>
    p.blocks.forEach((b) => {
      if (!order.includes(b.tableId)) order.push(b.tableId);
    })
  );
  expect(order).toEqual(tables.map((t) => t.id));

  // La dernière page est réduite à son contenu.
  if (pages.length > 0) {
    const last = pages[pages.length - 1];
    const bottom = Math.max(...last.blocks.map((b) => b.y + HEADER_H + (b.to - b.from) * ROW_H));
    expect(last.height).toBe(bottom + PDF_MARGIN);
    expect(last.height).toBeLessThanOrEqual(PDF_LIST_PAGE_H);
  }
}

describe("fieldListPages avec 13 tables", () => {
  const counts = [72, 33, 28, 14, 12, 10, 9, 5, 4, 3, 1, 1, 0];
  const tables = counts.map((n, i) => makeTable(`T${i}`, n));
  const pages = fieldListPages(tables);
  const blocksOf = (id) => pages.flatMap((p) => p.blocks).filter((b) => b.tableId === id);

  it("place chaque champ de chaque table une seule fois, dans l'ordre", () => {
    const seen = {};
    pages.forEach((p) =>
      p.blocks.forEach((b) => {
        seen[b.tableId] = seen[b.tableId] || [];
        for (let i = b.from; i < b.to; i++) seen[b.tableId].push(i);
      })
    );
    tables.forEach((t) => {
      expect(seen[t.id] || []).toEqual(t.fields.map((_, i) => i));
    });
  });

  it("ne fait chevaucher aucun bloc et n'en fait sortir aucun de la page", () => {
    checkPages(tables, pages);
  });

  it("coupe seulement la table de 72 champs, et ses suites ont isContinuation", () => {
    const cut = tables.filter((t) => blocksOf(t.id).length > 1).map((t) => t.id);
    expect(cut).toEqual(["T0"]);
    const blocks = blocksOf("T0");
    expect(blocks[0].isContinuation).toBe(false);
    blocks.slice(1).forEach((b) => expect(b.isContinuation).toBe(true));
    // Les autres blocs ne sont jamais des suites.
    pages
      .flatMap((p) => p.blocks)
      .filter((b) => b.tableId !== "T0")
      .forEach((b) => expect(b.isContinuation).toBe(false));
  });

  it("garde l'ordre des tables", () => {
    const order = [];
    pages.forEach((p) =>
      p.blocks.forEach((b) => {
        if (!order.includes(b.tableId)) order.push(b.tableId);
      })
    );
    expect(order).toEqual(tables.map((t) => t.id));
  });

  it("donne un bloc à la table sans champ", () => {
    const blocks = blocksOf("T12");
    expect(blocks).toHaveLength(1);
    expect(blocks[0].from).toBe(0);
    expect(blocks[0].to).toBe(0);
  });

  it("réduit la dernière page à son contenu", () => {
    const last = pages[pages.length - 1];
    const bottom = Math.max(...last.blocks.map((b) => b.y + HEADER_H + (b.to - b.from) * ROW_H));
    expect(last.height).toBe(bottom + PDF_MARGIN);
  });
});

describe("fieldListPages avec 45 tables et 677 champs", () => {
  // Répartition inégale : 10 grosses tables (357 champs), puis 35 tables de 9 ou 10 champs.
  const counts = [72, 60, 40, 35, 30, 28, 26, 24, 22, 20];
  for (let i = 0; i < 35; i++) counts.push(i < 5 ? 10 : 9);
  const tables = counts.map((n, i) => makeTable(`T${i}`, n));

  it("a bien 45 tables et 677 champs", () => {
    expect(tables).toHaveLength(45);
    expect(tables.reduce((s, t) => s + t.fields.length, 0)).toBe(677);
  });

  it("s'étale sur plusieurs pages avec les mêmes garanties", () => {
    const pages = fieldListPages(tables);
    expect(pages.length).toBeGreaterThan(1);
    checkPages(tables, pages);
    pages.forEach((p) => expect(p.blocks.length).toBeGreaterThan(0));
    // Seules les pages avant la dernière gardent la hauteur complète.
    pages.slice(0, -1).forEach((p) => expect(p.height).toBe(PDF_LIST_PAGE_H));
    pages.forEach((p) => {
      p.blocks.forEach((b) => {
        const col = Math.round((b.x - PDF_MARGIN) / (PDF_LIST_CARD_W + PDF_LIST_GAP));
        expect(col).toBeLessThan(PDF_LIST_COLUMNS);
      });
    });
  });

  it("n'ajoute isContinuation qu'aux suites d'une table coupée", () => {
    const pages = fieldListPages(tables);
    pages
      .flatMap((p) => p.blocks)
      .forEach((b) => {
        expect(b.isContinuation).toBe(b.from > 0);
      });
  });
});

describe("fieldListPages cas limites", () => {
  it("accepte une liste vide sans erreur", () => {
    expect(() => fieldListPages([])).not.toThrow();
    expect(fieldListPages([])).toEqual([]);
  });
});

describe("svgPathToPdfOps", () => {
  it("convertit M et L en opérations m et l", () => {
    expect(svgPathToPdfOps("M 10 20 L 30 40")).toEqual([
      { op: "m", c: [10, 20] },
      { op: "l", c: [30, 40] },
    ]);
  });

  it("accepte plusieurs M dans un même tracé", () => {
    const ops = svgPathToPdfOps("M 0 0 L 5 5 M 10 10 L 15 15");
    expect(ops.map((o) => o.op)).toEqual(["m", "l", "m", "l"]);
    expect(ops[2].c).toEqual([10, 10]);
  });

  it("convertit une courbe Q en cubique avec les bons points de contrôle", () => {
    // Départ (0,0), contrôle (30,0), arrivée (30,30).
    const ops = svgPathToPdfOps("M 0 0 Q 30 0 30 30");
    expect(ops).toHaveLength(2);
    expect(ops[1].op).toBe("c");
    const expected = [20, 0, 30, 10, 30, 30];
    expect(ops[1].c).toHaveLength(6);
    ops[1].c.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 6));
  });

  it("part du point courant laissé par la commande précédente", () => {
    // Après L 10 10, la courbe Q part de (10,10).
    const ops = svgPathToPdfOps("M 0 0 L 10 10 Q 40 10 40 40");
    const [c1x, c1y, c2x, c2y, ex, ey] = ops[2].c;
    expect(c1x).toBeCloseTo(10 + (2 / 3) * 30, 6);
    expect(c1y).toBeCloseTo(10, 6);
    expect(c2x).toBeCloseTo(40, 6);
    expect(c2y).toBeCloseTo(40 + (2 / 3) * (10 - 40), 6);
    expect([ex, ey]).toEqual([40, 40]);
  });

  it("convertit un tracé complet de connectorPath, mêmes départ et arrivée", () => {
    const a = { x: 100, y: 50 };
    const b = { x: 300, y: 150 };
    const ops = svgPathToPdfOps(connectorPath(a, b, "ref"));
    // Le fil : 3 segments droits, 2 courbes, départ à a et arrivée à b.
    expect(ops.slice(0, 6).map((o) => o.op)).toEqual(["m", "l", "c", "l", "c", "l"]);
    expect(ops[0].c).toEqual([a.x, a.y]);
    expect(ops[5].c).toEqual([b.x, b.y]);
    // Chaque courbe finit sur le point attendu du coude (rayon 8, milieu x = 200).
    expect(ops[2].c.slice(4)).toEqual([200, 58]);
    expect(ops[4].c.slice(4)).toEqual([208, 150]);
    // Les marques de cardinalité : fourche (m l m l) puis trait (m l).
    expect(ops.slice(6).map((o) => o.op)).toEqual(["m", "l", "m", "l", "m", "l"]);
    // La fourche part de la source, le trait est à côté de la cible.
    expect(ops[6].c).toEqual([a.x, a.y]);
    expect(ops[10].c[0]).toBe(b.x - 8);
  });

  it("convertit un tracé en ligne droite quand les deux points ont la même hauteur", () => {
    const ops = svgPathToPdfOps(connectorPath({ x: 0, y: 40 }, { x: 200, y: 40 }, "ref"));
    expect(ops[0]).toEqual({ op: "m", c: [0, 40] });
    expect(ops[1]).toEqual({ op: "l", c: [200, 40] });
    expect(ops.some((o) => o.op === "c")).toBe(false);
  });

  it("lit les nombres négatifs", () => {
    expect(svgPathToPdfOps("M -10 -20 L -30 40")).toEqual([
      { op: "m", c: [-10, -20] },
      { op: "l", c: [-30, 40] },
    ]);
  });

  it("lit les nombres décimaux", () => {
    expect(svgPathToPdfOps("M 1.5 2.25 L 0.5 -3.75")).toEqual([
      { op: "m", c: [1.5, 2.25] },
      { op: "l", c: [0.5, -3.75] },
    ]);
  });

  it("renvoie une liste vide pour un tracé vide ou sans commande", () => {
    expect(svgPathToPdfOps("")).toEqual([]);
    expect(svgPathToPdfOps("12 34")).toEqual([]);
  });
});

describe("pdfFileName", () => {
  const date = new Date(2026, 0, 5); // 5 janvier 2026 (date locale)

  it("nomme le PDF complet quand il n'y a pas de focus", () => {
    expect(pdfFileName(null, date)).toBe("modele-de-donnees_complet_2026-01-05.pdf");
  });

  it("utilise le nom de la table avec un focus", () => {
    expect(pdfFileName("Clients", date)).toBe("modele-de-donnees_clients_2026-01-05.pdf");
  });

  it("retire les accents et remplace les espaces par des tirets", () => {
    expect(pdfFileName("Éléphant  Rose", date)).toBe("modele-de-donnees_elephant-rose_2026-01-05.pdf");
  });

  it("coupe un nom très long sans tiret final", () => {
    const name = pdfFileName("a".repeat(100), date);
    expect(name).toBe(`modele-de-donnees_${"a".repeat(40)}_2026-01-05.pdf`);
    const withDash = pdfFileName("a".repeat(39) + " bbbb", date);
    expect(withDash).not.toMatch(/-_/);
  });

  it("utilise « table » pour un nom sans lettre ni chiffre", () => {
    expect(pdfFileName("***", date)).toBe("modele-de-donnees_table_2026-01-05.pdf");
    expect(pdfFileName("日本語", date)).toBe("modele-de-donnees_table_2026-01-05.pdf");
  });

  it("écrit le jour et le mois sur deux chiffres", () => {
    expect(pdfFileName(null, new Date(2026, 2, 7))).toContain("_2026-03-07.pdf");
    expect(pdfFileName(null, new Date(2026, 10, 25))).toContain("_2026-11-25.pdf");
  });
});

describe("toPdfText", () => {
  it("garde les accents, œ, €, guillemets français et apostrophe courbe", () => {
    const text = "Éléphant à côté, cœur, 5 €, « bonjour », l’été";
    expect(toPdfText(text)).toBe(text);
  });

  it("recompose les accents décomposés", () => {
    expect(toPdfText("e\u0301")).toBe("\u00e9");
    expect(toPdfText("Cre\u0301e\u0300")).toBe("Créè");
  });

  it("remplace une flèche par un seul « ? »", () => {
    expect(toPdfText("a→b")).toBe("a?b");
  });

  it("remplace un emoji par un seul « ? »", () => {
    expect(toPdfText("a😀b")).toBe("a?b");
  });

  it("remplace un caractère japonais par un seul « ? »", () => {
    expect(toPdfText("a日b")).toBe("a?b");
  });

  it("laisse une chaîne vide vide", () => {
    expect(toPdfText("")).toBe("");
  });
});

describe("truncateToWidth", () => {
  const measure = (s) => Array.from(s).length * 10;

  it("laisse un texte court inchangé", () => {
    expect(truncateToWidth("abc", 100, measure)).toBe("abc");
    expect(truncateToWidth("abcdefghij", 100, measure)).toBe("abcdefghij");
  });

  it("coupe un texte long avec « … » sans dépasser la limite", () => {
    const result = truncateToWidth("abcdefghijklmnop", 100, measure);
    expect(result.endsWith("…")).toBe(true);
    expect(measure(result)).toBeLessThanOrEqual(100);
    expect(result).toBe("abcdefghi…");
  });

  it("ne plante pas avec une limite minuscule", () => {
    expect(() => truncateToWidth("abcdef", 1, measure)).not.toThrow();
    expect(() => truncateToWidth("abcdef", 0, measure)).not.toThrow();
    expect(truncateToWidth("abcdef", 1, measure)).toBe("…");
  });
});
