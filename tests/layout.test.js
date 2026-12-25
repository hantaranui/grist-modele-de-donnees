import { describe, it, expect } from "vitest";
import {
  computeGridLayout,
  cardHeight,
  focusLayout,
  searchLayout,
  shiftTablesBelow,
  FOCUS_GAP_X,
  FOCUS_MARGIN
} from "../src/layout.js";
import { CARD_W, HEADER_H, ROW_H } from "../src/constants.js";
import { summarizeLinkedTables } from "../src/focus.js";
import { buildConnections } from "../src/data/connections.js";
import { computeFocusZoom, tablesBounds, FOCUS_MIN_ZOOM } from "../src/zoom.js";

function table(id, fieldCount) {
  return { id, fields: Array.from({ length: fieldCount }, (_, i) => ({ name: `f${i}`, type: "text" })) };
}

describe("cardHeight", () => {
  it("additionne l'en-tête et une ligne par champ", () => {
    expect(cardHeight(table("A", 4))).toBe(HEADER_H + 4 * ROW_H);
  });

  it("table résumée : une ligne de plus quand hiddenFieldCount est positif", () => {
    const summarized = { ...table("A", 2), hiddenFieldCount: 5, totalFieldCount: 7 };
    expect(cardHeight(summarized)).toBe(HEADER_H + 2 * ROW_H + ROW_H);
  });

  it("table résumée : pas de ligne de plus quand hiddenFieldCount vaut 0", () => {
    const zero = { ...table("A", 2), hiddenFieldCount: 0 };
    expect(cardHeight(zero)).toBe(HEADER_H + 2 * ROW_H);
  });
});

describe("computeGridLayout", () => {
  it("empile les premières tables dans la même colonne", () => {
    const positions = computeGridLayout([table("A", 3), table("B", 2)]);
    expect(positions.A.x).toBe(positions.B.x);
    expect(positions.B.y).toBeGreaterThan(positions.A.y);
  });

  it("démarre une nouvelle colonne quand la hauteur dépasse le maximum", () => {
    // Une table très haute doit forcer un retour à la ligne pour la suivante.
    const huge = table("Big", 40);
    const positions = computeGridLayout([huge, table("Next", 1)]);
    expect(positions.Next.x).toBeGreaterThan(positions.Big.x);
    expect(positions.Next.y).toBe(positions.Big.y);
  });

  it("espace les colonnes de la largeur d'une carte plus la marge", () => {
    const huge = table("Big", 40);
    const positions = computeGridLayout([huge, table("Next", 1)]);
    expect(positions.Next.x - positions.Big.x).toBe(CARD_W + 40);
  });

  it("est déterministe pour les mêmes tables", () => {
    const tables = [table("A", 3), table("B", 5), table("C", 2)];
    expect(computeGridLayout(tables)).toEqual(computeGridLayout(tables));
  });
});

describe("shiftTablesBelow", () => {
  // E : table dépliée. Plus bas dans la même colonne : B, F. Plus haut : H.
  // Autre colonne (trop loin pour chevaucher en largeur) : D.
  function makePositions() {
    return {
      E: { x: 1000, y: 1500 },
      B: { x: 1000, y: 1800 },
      F: { x: 1100, y: 2400 }, // même colonne, un peu décalée en x : chevauche encore
      H: { x: 1000, y: 1200 },
      D: { x: 1000 + CARD_W + FOCUS_GAP_X, y: 1900 }
    };
  }

  it("décale de delta les tables plus bas dans la même colonne", () => {
    const result = shiftTablesBelow(makePositions(), "E", 300);
    expect(result.B).toEqual({ x: 1000, y: 2100 });
    expect(result.F).toEqual({ x: 1100, y: 2700 });
  });

  it("laisse inchangées la table dépliée et les tables plus hautes", () => {
    const result = shiftTablesBelow(makePositions(), "E", 300);
    expect(result.E).toEqual({ x: 1000, y: 1500 });
    expect(result.H).toEqual({ x: 1000, y: 1200 });
  });

  it("laisse inchangées les tables des autres colonnes", () => {
    const result = shiftTablesBelow(makePositions(), "E", 300);
    expect(result.D).toEqual(makePositions().D);
  });

  it("une table à la même hauteur que la table dépliée n'est pas décalée", () => {
    const positions = { E: { x: 0, y: 500 }, S: { x: 0, y: 500 } };
    expect(shiftTablesBelow(positions, "E", 100).S).toEqual({ x: 0, y: 500 });
  });

  it("déplier puis réduire (delta, puis -delta) rend les positions de départ", () => {
    const start = makePositions();
    const expanded = shiftTablesBelow(start, "E", 450);
    expect(expanded).not.toEqual(start);
    expect(shiftTablesBelow(expanded, "E", -450)).toEqual(start);
  });

  it("une position ne devient jamais négative", () => {
    const positions = { E: { x: 0, y: 0 }, B: { x: 0, y: 100 } };
    expect(shiftTablesBelow(positions, "E", -500).B.y).toBe(0);
  });

  it("un delta nul ne change aucune position", () => {
    expect(shiftTablesBelow(makePositions(), "E", 0)).toEqual(makePositions());
  });

  it("ne modifie pas les objets reçus et renvoie de nouveaux objets", () => {
    const positions = makePositions();
    const copy = JSON.parse(JSON.stringify(positions));
    Object.values(positions).forEach((p) => Object.freeze(p));
    Object.freeze(positions);
    let result;
    expect(() => {
      result = shiftTablesBelow(positions, "E", 300);
    }).not.toThrow();
    expect(positions).toEqual(copy);
    Object.keys(positions).forEach((id) => expect(result[id]).not.toBe(positions[id]));
  });

  it("table inconnue : aucune position ne change", () => {
    expect(shiftTablesBelow(makePositions(), "Inconnue", 300)).toEqual(makePositions());
  });
});

describe("focusLayout", () => {
  const COLUMN_STEP = CARD_W + FOCUS_GAP_X;

  // Deux cartes se chevauchent si leurs rectangles se recoupent.
  function overlaps(t1, p1, t2, p2) {
    const sepX = p1.x + CARD_W <= p2.x || p2.x + CARD_W <= p1.x;
    const sepY = p1.y + cardHeight(t1) <= p2.y || p2.y + cardHeight(t2) <= p1.y;
    return !(sepX || sepY);
  }

  function expectNoOverlap(all, positions) {
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        expect(overlaps(all[i], positions[all[i].id], all[j], positions[all[j].id])).toBe(false);
      }
    }
  }

  it("exemple Livres : Adherents seule à gauche, Exemplaires et Abonnements à droite, Livres au centre", () => {
    const livres = table("Livres", 1);
    const exemplaires = table("Exemplaires", 27);
    const adherents = table("Adherents", 33);
    const abonnements = table("Abonnements", 5);
    const pos = focusLayout(livres, [exemplaires, adherents, abonnements]);

    expect(pos.Adherents.x).toBe(FOCUS_MARGIN);
    expect(pos.Livres.x).toBe(FOCUS_MARGIN + COLUMN_STEP);
    expect(pos.Exemplaires.x).toBe(FOCUS_MARGIN + 2 * COLUMN_STEP);
    expect(pos.Abonnements.x).toBe(pos.Exemplaires.x);
  });

  it("exemple Livres : la colonne de droite fait 980 px de haut au total", () => {
    const linked = [table("Exemplaires", 27), table("Adherents", 33), table("Abonnements", 5)];
    const pos = focusLayout(table("Livres", 1), linked);
    const bottom = pos.Abonnements.y + cardHeight(linked[2]);
    expect(bottom - pos.Exemplaires.y).toBe(980);
  });

  it("exemple Livres : Exemplaires est placée au-dessus d'Abonnements (ordre reçu)", () => {
    const pos = focusLayout(table("Livres", 1), [
      table("Exemplaires", 27),
      table("Adherents", 33),
      table("Abonnements", 5)
    ]);
    expect(pos.Abonnements.y).toBeGreaterThan(pos.Exemplaires.y);
  });

  it("sans table liée : seule la table choisie est placée, au point de départ", () => {
    const pos = focusLayout(table("Seule", 3), []);
    expect(pos).toEqual({ Seule: { x: FOCUS_MARGIN, y: FOCUS_MARGIN } });
  });

  it("avec une seule table liée : les deux tables sont placées et aucune carte ne se chevauche", () => {
    const focused = table("C", 4);
    const linked = [table("L1", 10)];
    const pos = focusLayout(focused, linked);
    expect(Object.keys(pos).sort()).toEqual(["C", "L1"]);
    expectNoOverlap([focused, ...linked], pos);
  });

  it("aucune carte n'en chevauche une autre avec 3 tables liées de hauteurs très différentes", () => {
    const focused = table("C", 2);
    const linked = [table("A", 40), table("B", 1), table("D", 15)];
    expectNoOverlap([focused, ...linked], focusLayout(focused, linked));
  });

  it("aucune carte n'en chevauche une autre avec 10 tables liées de hauteurs très différentes", () => {
    const focused = table("C", 7);
    const counts = [1, 50, 3, 33, 2, 27, 12, 1, 40, 5];
    const linked = counts.map((n, i) => table(`T${i}`, n));
    expectNoOverlap([focused, ...linked], focusLayout(focused, linked));
  });

  it("toutes les tables ont une position (0, 1, 3 et 10 tables liées)", () => {
    [0, 1, 3, 10].forEach((n) => {
      const focused = table("C", 2);
      const linked = Array.from({ length: n }, (_, i) => table(`T${i}`, (i * 7) % 30 + 1));
      const pos = focusLayout(focused, linked);
      expect(Object.keys(pos).length).toBe(n + 1);
      [focused, ...linked].forEach((t) => {
        expect(Number.isFinite(pos[t.id].x)).toBe(true);
        expect(Number.isFinite(pos[t.id].y)).toBe(true);
      });
    });
  });

  it("le haut des colonnes est aligné sur le point de départ en y", () => {
    const focused = table("C", 2);
    const linked = [table("A", 30), table("B", 20), table("D", 5), table("E", 1)];
    const pos = focusLayout(focused, linked, 100, 200);
    expect(pos.C.y).toBe(200);
    const topsByColumn = new Map();
    Object.values(pos).forEach((p) => {
      topsByColumn.set(p.x, Math.min(topsByColumn.get(p.x) ?? Infinity, p.y));
    });
    topsByColumn.forEach((top) => expect(top).toBe(200));
  });

  it("garde l'ordre reçu à l'intérieur d'une colonne", () => {
    const focused = table("C", 2);
    const linked = [table("D", 5), table("A", 5), table("B", 5), table("E", 5)];
    const pos = focusLayout(focused, linked);
    const order = linked.map((t) => t.id);
    [pos.D.x, pos.A.x, pos.B.x, pos.E.x]
      .filter((x, i, arr) => arr.indexOf(x) === i)
      .forEach((colX) => {
        const inColumn = order.filter((id) => pos[id].x === colX);
        const ys = inColumn.map((id) => pos[id].y);
        expect(ys).toEqual([...ys].sort((a, b) => a - b));
      });
  });

  it("ne modifie pas les paramètres reçus", () => {
    const focused = table("C", 2);
    const linked = [table("A", 30), table("B", 1), table("D", 12)];
    const focusedCopy = JSON.parse(JSON.stringify(focused));
    const linkedCopy = JSON.parse(JSON.stringify(linked));
    focusLayout(focused, linked);
    expect(focused).toEqual(focusedCopy);
    expect(linked).toEqual(linkedCopy);
  });

  it("ignore la table choisie si elle figure aussi dans les tables liées", () => {
    const focused = table("C", 2);
    const pos = focusLayout(focused, [focused, table("A", 3)]);
    expect(Object.keys(pos).sort()).toEqual(["A", "C"]);
    expectNoOverlap([focused, table("A", 3)], pos);
  });

  it("utilise le point de départ fourni", () => {
    const pos = focusLayout(table("C", 2), [], 10, 20);
    expect(pos.C).toEqual({ x: 10, y: 20 });
  });

  it("est déterministe pour les mêmes tables", () => {
    const focused = table("C", 2);
    const linked = [table("A", 30), table("B", 1), table("D", 12)];
    expect(focusLayout(focused, linked)).toEqual(focusLayout(focused, linked));
  });

  it("ensemble : table choisie de 27 champs et 12 tables liées résumées, sans chevauchement et lisible dans 1085 × 605 px", () => {
    const focused = table("Choisie", 27);
    const counts = [72, 33, 14, 12, 10, 9, 5, 3, 3, 1, 1, 1];
    // Chaque table liée a son premier champ qui pointe vers la table choisie.
    const linkedFull = counts.map((n, i) => {
      const t = table(`L${i}`, n);
      t.fields[0] = { name: "versChoisie", type: "ref", ref: "Choisie" };
      return t;
    });
    const all = [focused, ...linkedFull];
    const summarized = summarizeLinkedTables(all, buildConnections(all), "Choisie");
    const linked = summarized.filter((t) => t.id !== "Choisie");

    const pos = focusLayout(summarized[0], linked);
    expectNoOverlap(summarized, pos);

    const bounds = tablesBounds(summarized, pos, CARD_W, cardHeight);
    const zoom = computeFocusZoom(bounds, { width: 1085, height: 605 });
    expect(zoom).toBeGreaterThan(FOCUS_MIN_ZOOM);
  });
});

describe("searchLayout", () => {
  it("zéro table : renvoie un objet vide", () => {
    expect(searchLayout([])).toEqual({});
  });

  it("une seule table : placée au point de départ", () => {
    expect(searchLayout([table("Livres", 3)])).toEqual({ Livres: { x: FOCUS_MARGIN, y: FOCUS_MARGIN } });
  });

  it("quatre tables : trois côte à côte, la quatrième sous la moins haute", () => {
    const b = table("b", 2);
    const pos = searchLayout([table("a", 8), b, table("c", 5), table("d", 1)]);
    const columnStep = CARD_W + FOCUS_GAP_X;
    expect(pos).toEqual({
      a: { x: FOCUS_MARGIN, y: FOCUS_MARGIN },
      b: { x: FOCUS_MARGIN + columnStep, y: FOCUS_MARGIN },
      c: { x: FOCUS_MARGIN + 2 * columnStep, y: FOCUS_MARGIN },
      // 40 px : écart vertical entre deux cartes (GAP_Y, non exporté par layout.js).
      d: { x: FOCUS_MARGIN + columnStep, y: FOCUS_MARGIN + cardHeight(b) + 40 }
    });
  });

  it("29 tables de tailles variées : chacune a une position et aucune n'en chevauche une autre", () => {
    const tables = Array.from({ length: 29 }, (_, i) => table(`T${i}`, (i * 7) % 30 + 1));
    const pos = searchLayout(tables);

    expect(Object.keys(pos).sort()).toEqual(tables.map((t) => t.id).sort());
    tables.forEach((t) => {
      expect(Number.isFinite(pos[t.id].x)).toBe(true);
      expect(Number.isFinite(pos[t.id].y)).toBe(true);
    });

    // Deux cartes se chevauchent si leurs rectangles se recoupent.
    const overlapping = [];
    tables.forEach((t1, i) => {
      tables.slice(i + 1).forEach((t2) => {
        const p1 = pos[t1.id];
        const p2 = pos[t2.id];
        const overlapX = p1.x < p2.x + CARD_W && p2.x < p1.x + CARD_W;
        const overlapY = p1.y < p2.y + cardHeight(t2) && p2.y < p1.y + cardHeight(t1);
        if (overlapX && overlapY) overlapping.push(`${t1.id} / ${t2.id}`);
      });
    });
    expect(overlapping).toEqual([]);
  });

  it("ne modifie pas les tables reçues", () => {
    const tables = [table("a", 8), table("b", 2), table("c", 5), table("d", 1)];
    const copy = JSON.parse(JSON.stringify(tables));
    searchLayout(tables);
    expect(tables).toEqual(copy);
  });
});
