import { describe, it, expect } from "vitest";
import { CARD_W, HEADER_H, ROW_H } from "../src/constants.js";
import { cardHeight } from "../src/layout.js";
import { buildConnections } from "../src/data/connections.js";
import { svgPathToPdfOps } from "../src/pdfLayout.js";
import { overviewTables, layoutFullSchema, fullSchemaLayout, roundedPath } from "../src/pdfFull.js";

// Valeurs fictives uniquement (noms de tables et de champs inventés).

// Petit générateur de nombres à départ fixe (jamais Math.random).
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTable(id, fields) {
  return { id, name: id, fields };
}
const plain = (name) => ({ name, type: "Text" });
const ref = (name, to, extra = {}) => ({ name, type: "ref", ref: to, ...extra });
const refList = (name, to, extra = {}) => ({ name, type: "reflist", ref: to, ...extra });

// Ordre d'utilisation réel : liaisons, tables réduites, liaisons des tables réduites.
function prepare(tables) {
  const connections = buildConnections(tables);
  const reduced = overviewTables(tables, connections);
  const links = buildConnections(reduced);
  return { reduced, links };
}

// Petit modèle écrit à la main : une auto-liaison, une paire miroir, une table seule.
function handModel() {
  return [
    makeTable("Clients", [plain("nom"), plain("ville"), ref("referent", "Employes"), plain("notes")]),
    makeTable("Employes", [
      plain("nom"),
      ref("equipe", "Equipes", { reverseField: { table: "Equipes", name: "membres" } }),
      ref("chef", "Employes"),
    ]),
    makeTable("Equipes", [
      plain("nom"),
      refList("membres", "Employes", { reverseField: { table: "Employes", name: "equipe" } }),
    ]),
    makeTable("Commandes", [plain("numero"), ref("client", "Clients"), refList("produits", "Produits"), plain("total")]),
    makeTable("Produits", [plain("nom"), plain("prix")]),
    makeTable("Archives", [plain("a"), plain("b"), plain("c")]),
  ];
}

// Modèle fabriqué avec un départ fixe : n tables, 1 à 8 champs, des liaisons au hasard
// (y compris vers la table elle-même).
function makeModel(n) {
  const rand = seededRandom(1000 + n);
  const tables = [];
  for (let i = 0; i < n; i++) {
    const count = 1 + Math.floor(rand() * 8);
    const fields = [];
    for (let j = 0; j < count; j++) {
      const name = `champ${j}`;
      if (rand() < 0.35) {
        const target = `T${Math.floor(rand() * n)}`;
        fields.push(rand() < 0.3 ? refList(name, target) : ref(name, target));
      } else {
        fields.push(plain(name));
      }
    }
    tables.push(makeTable(`T${i}`, fields));
  }
  return tables;
}

const MODELS = [];
for (let n = 1; n <= 50; n++) MODELS.push({ label: `${n} tables`, tables: makeModel(n) });
MODELS.push({ label: "modèle écrit à la main", tables: handModel() });

const CONFIGS = [1, 3, 5, 8, "full"];
const runLayout = (reduced, links, config) =>
  config === "full" ? fullSchemaLayout(reduced, links) : layoutFullSchema(reduced, links, config);

// Calcul mis en mémoire : un modèle et une configuration ne sont calculés qu'une fois.
const cache = new Map();
function getResult(modelIndex, config) {
  const key = `${modelIndex}:${config}`;
  if (!cache.has(key)) {
    const { reduced, links } = prepare(MODELS[modelIndex].tables);
    cache.set(key, { reduced, links, layout: runLayout(reduced, links, config) });
  }
  return cache.get(key);
}

// ---------- Outils de géométrie ----------

const EPS = 1e-6;
const cardRect = (table, positions) => {
  const p = positions[table.id];
  return { x: p.x, y: p.y, w: CARD_W, h: cardHeight(table) };
};
const segmentsOf = (points) => points.slice(1).map((p, i) => ({ a: points[i], b: p }));
const isHorizontal = ({ a, b }) => Math.abs(a[1] - b[1]) < EPS;
const isVertical = ({ a, b }) => Math.abs(a[0] - b[0]) < EPS;
const nonSelfLinks = (links) => links.filter((l) => l.from !== l.to);

// ---------- Vérifications : chacune renvoie le nombre de défauts ----------

// Cas 6 : une position par table, aucune carte ne chevauche une autre.
function checkPositionsAndOverlap({ reduced, layout }) {
  let defects = 0;
  reduced.forEach((t) => {
    const p = layout.positions[t.id];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) defects++;
  });
  if (defects > 0) return defects;
  const rects = reduced.map((t) => cardRect(t, layout.positions));
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      if (a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS) defects++;
    }
  }
  return defects;
}

// Cas 7 : un trait par liaison (sauf auto-liaison), avec les bons key, from, to.
function checkWiresMatchLinks({ links, layout }) {
  const expected = nonSelfLinks(links);
  if (layout.wires.length !== expected.length) return 1 + Math.abs(layout.wires.length - expected.length);
  let defects = 0;
  expected.forEach((l, i) => {
    const w = layout.wires[i];
    if (w.key !== l.key || w.from !== l.from || w.to !== l.to) defects++;
  });
  return defects;
}

// Cas 8 : départ sur un bord de la carte source, près du milieu de la ligne du champ ;
// arrivée sur un bord de la carte visée, dans la hauteur de l'en-tête.
function checkWireEnds({ reduced, links, layout }) {
  const byKey = new Map(links.map((l) => [l.key, l]));
  let defects = 0;
  layout.wires.forEach((w) => {
    const link = byKey.get(w.key);
    const src = layout.positions[w.from];
    const dst = layout.positions[w.to];
    if (!link || !src || !dst) {
      defects++;
      return;
    }
    const [x0, y0] = w.points[0];
    const [x1, y1] = w.points[w.points.length - 1];
    const onSrcEdge = Math.abs(x0 - src.x) < EPS || Math.abs(x0 - (src.x + CARD_W)) < EPS;
    const rowMiddle = src.y + HEADER_H + link.fieldIndex * ROW_H + ROW_H / 2;
    if (!onSrcEdge || Math.abs(y0 - rowMiddle) >= 4) defects++;
    const onDstEdge = Math.abs(x1 - dst.x) < EPS || Math.abs(x1 - (dst.x + CARD_W)) < EPS;
    if (!onDstEdge || y1 < dst.y - EPS || y1 > dst.y + HEADER_H + EPS) defects++;
  });
  return defects;
}

// Cas 9 : tronçons horizontaux ou verticaux, tous les points dans la page.
function checkSegmentsAndPage({ layout }) {
  let defects = 0;
  layout.wires.forEach((w) => {
    segmentsOf(w.points).forEach((s) => {
      if (!isHorizontal(s) && !isVertical(s)) defects++;
    });
    w.points.forEach(([x, y]) => {
      if (!(x >= -EPS && x <= layout.width + EPS && y >= -EPS && y <= layout.height + EPS)) defects++;
    });
  });
  return defects;
}

// Cas 10 : aucun tronçon ne passe sous une carte (1 px de tolérance sur les bords).
function checkNoSegmentUnderCard({ reduced, layout }) {
  const rects = reduced.map((t) => cardRect(t, layout.positions));
  let defects = 0;
  layout.wires.forEach((w) => {
    segmentsOf(w.points).forEach(({ a, b }) => {
      const minX = Math.min(a[0], b[0]);
      const maxX = Math.max(a[0], b[0]);
      const minY = Math.min(a[1], b[1]);
      const maxY = Math.max(a[1], b[1]);
      rects.forEach((r) => {
        if (maxX > r.x + 1 && minX < r.x + r.w - 1 && maxY > r.y + 1 && minY < r.y + r.h - 1) defects++;
      });
    });
  });
  return defects;
}

// Cas 11 : deux traits vers des tables différentes ne se superposent pas.
function checkNoOverlappingWires({ layout }) {
  const all = layout.wires.map((w) => ({ to: w.to, segs: segmentsOf(w.points) }));
  let defects = 0;
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (all[i].to === all[j].to) continue;
      all[i].segs.forEach((s) => {
        all[j].segs.forEach((t) => {
          if (isHorizontal(s) && isHorizontal(t) && Math.abs(s.a[1] - t.a[1]) < 2) {
            const common =
              Math.min(Math.max(s.a[0], s.b[0]), Math.max(t.a[0], t.b[0])) -
              Math.max(Math.min(s.a[0], s.b[0]), Math.min(t.a[0], t.b[0]));
            if (common > 2) defects++;
          } else if (isVertical(s) && isVertical(t) && Math.abs(s.a[0] - t.a[0]) < 2) {
            const common =
              Math.min(Math.max(s.a[1], s.b[1]), Math.max(t.a[1], t.b[1])) -
              Math.max(Math.min(s.a[1], s.b[1]), Math.min(t.a[1], t.b[1]));
            if (common > 2) defects++;
          }
        });
      });
    }
  }
  return defects;
}

// Cas 12 : les tables sans liaison sont plus bas que toutes les tables liées.
function checkIsolatedBelow({ reduced, links, layout }) {
  const linkedIds = new Set();
  nonSelfLinks(links).forEach((l) => {
    linkedIds.add(l.from);
    linkedIds.add(l.to);
  });
  const linked = reduced.filter((t) => linkedIds.has(t.id));
  const isolated = reduced.filter((t) => !linkedIds.has(t.id));
  let defects = 0;
  isolated.forEach((iso) => {
    linked.forEach((t) => {
      if (layout.positions[iso.id].y < layout.positions[t.id].y + cardHeight(t) - EPS) defects++;
    });
  });
  return defects;
}

// Cas 13 : le même modèle, recalculé depuis zéro, donne exactement le même résultat.
function checkDeterministic(model, config, layout) {
  const { reduced, links } = prepare(model.tables);
  return JSON.stringify(runLayout(reduced, links, config)) === JSON.stringify(layout) ? 0 : 1;
}

const CHECKS = [
  ["donne une position à chaque table sans qu'aucune carte n'en chevauche une autre", checkPositionsAndOverlap],
  ["donne un trait par liaison avec les bons key, from et to", checkWiresMatchLinks],
  ["fait partir et arriver chaque trait sur les bords des bonnes cartes, à la bonne hauteur", checkWireEnds],
  ["trace des tronçons horizontaux ou verticaux, tous dans la page", checkSegmentsAndPage],
  ["ne fait passer aucun tronçon sous une carte", checkNoSegmentUnderCard],
  ["ne superpose jamais deux traits qui visent des tables différentes", checkNoOverlappingWires],
  ["place les tables sans liaison plus bas que toutes les tables liées", checkIsolatedBelow],
];

describe("overviewTables", () => {
  it("garde seulement les champs de liaison, dans leur ordre, avec les bons compteurs", () => {
    const tables = handModel();
    const result = overviewTables(tables, buildConnections(tables));
    const commandes = result.find((t) => t.id === "Commandes");
    expect(commandes.fields.map((f) => f.name)).toEqual(["client", "produits"]);
    expect(commandes.hiddenFieldCount).toBe(2);
    expect(commandes.totalFieldCount).toBe(4);
    const clients = result.find((t) => t.id === "Clients");
    expect(clients.fields.map((f) => f.name)).toEqual(["referent"]);
    expect(clients.hiddenFieldCount).toBe(3);
    expect(clients.totalFieldCount).toBe(4);
  });

  it("garde l'ordre d'origine même quand les liaisons sont mélangées avec d'autres champs", () => {
    const tables = [
      makeTable("A", [ref("z", "B"), plain("m"), refList("a", "B"), plain("k")]),
      makeTable("B", [plain("x")]),
    ];
    const result = overviewTables(tables, buildConnections(tables));
    expect(result[0].fields.map((f) => f.name)).toEqual(["z", "a"]);
  });

  it("ne garde aucun champ pour une table sans liaison sortante", () => {
    const tables = handModel();
    const result = overviewTables(tables, buildConnections(tables));
    const produits = result.find((t) => t.id === "Produits");
    expect(produits.fields).toEqual([]);
    expect(produits.hiddenFieldCount).toBe(2);
    expect(produits.totalFieldCount).toBe(2);
    const archives = result.find((t) => t.id === "Archives");
    expect(archives.fields).toEqual([]);
    expect(archives.hiddenFieldCount).toBe(3);
  });

  it("renvoie telle quelle une table dont tous les champs sont des liaisons", () => {
    const liens = makeTable("Liens", [ref("a", "Cible"), refList("b", "Cible")]);
    const tables = [liens, makeTable("Cible", [plain("nom")])];
    const result = overviewTables(tables, buildConnections(tables));
    expect(result[0]).toBe(liens);
    expect(result[0].hiddenFieldCount).toBeUndefined();
    expect(result[0].totalFieldCount).toBeUndefined();
  });

  it("garde les deux champs d'une paire miroir (liaison bidirectionnelle)", () => {
    const tables = [
      makeTable("A", [plain("nom"), refList("bs", "B", { reverseField: { table: "B", name: "a" } }), plain("note")]),
      makeTable("B", [plain("titre"), ref("a", "A", { reverseField: { table: "A", name: "bs" } }), plain("info")]),
    ];
    const connections = buildConnections(tables);
    expect(connections).toHaveLength(1);
    expect(connections[0].bidirectional).toBe(true);
    const result = overviewTables(tables, connections);
    expect(result[0].fields.map((f) => f.name)).toEqual(["bs"]);
    expect(result[1].fields.map((f) => f.name)).toEqual(["a"]);
    expect(result[0].hiddenFieldCount).toBe(2);
    expect(result[1].hiddenFieldCount).toBe(2);
  });

  it("ne modifie pas les tables d'origine", () => {
    const tables = handModel();
    const copy = JSON.parse(JSON.stringify(tables));
    overviewTables(tables, buildConnections(tables));
    expect(tables).toEqual(copy);
  });

  it("accepte une liste vide", () => {
    expect(overviewTables([], [])).toEqual([]);
  });
});

describe("mise en page du modèle entier : petit modèle écrit à la main", () => {
  const hand = MODELS.length - 1;
  it("ne donne aucun trait pour une table liée à elle-même", () => {
    const { layout, links } = getResult(hand, 3);
    expect(links.some((l) => l.key === "Employes.chef")).toBe(true);
    expect(layout.wires.some((w) => w.key === "Employes.chef")).toBe(false);
    expect(layout.wires.every((w) => w.from !== w.to)).toBe(true);
  });

  it("fusionne la paire miroir en un seul trait", () => {
    const { layout } = getResult(hand, 3);
    const mirrors = layout.wires.filter((w) => w.key === "Employes.equipe" || w.key === "Equipes.membres");
    expect(mirrors).toHaveLength(1);
  });

  it("place la table sans liaison (Archives) sous toutes les autres", () => {
    const { layout, reduced } = getResult(hand, 3);
    const bottomOfOthers = Math.max(
      ...reduced.filter((t) => t.id !== "Archives").map((t) => layout.positions[t.id].y + cardHeight(t))
    );
    expect(layout.positions.Archives.y).toBeGreaterThanOrEqual(bottomOfOthers);
  });
});

describe.each(CONFIGS)("mise en page du modèle entier avec %s colonne(s)", (config) => {
  const title = config === "full" ? "fullSchemaLayout" : `layoutFullSchema à ${config} colonne(s)`;
  CHECKS.forEach(([name, check]) => {
    it(`${title} : ${name}`, () => {
      MODELS.forEach((model, index) => {
        expect(check(getResult(index, config)), model.label).toBe(0);
      });
    });
  });

  it(`${title} : donne exactement le même résultat deux fois`, () => {
    MODELS.forEach((model, index) => {
      expect(checkDeterministic(model, config, getResult(index, config).layout), model.label).toBe(0);
    });
  });
});

describe("mise en page : cas limites", () => {
  it("ne plante pas sans aucune table (layoutFullSchema)", () => {
    [1, 3, 5, 8].forEach((cols) => {
      const layout = layoutFullSchema([], [], cols);
      expect(layout.wires).toEqual([]);
      expect(layout.positions).toEqual({});
    });
  });

  it("ne plante pas sans aucune table (fullSchemaLayout)", () => {
    const layout = fullSchemaLayout([], []);
    expect(layout.wires).toEqual([]);
    expect(layout.positions).toEqual({});
  });

  it("donne une position et aucun trait pour une seule table", () => {
    const tables = [makeTable("Seule", [plain("a"), plain("b")])];
    const { reduced, links } = prepare(tables);
    [1, 3, 8].forEach((cols) => {
      const layout = layoutFullSchema(reduced, links, cols);
      expect(Object.keys(layout.positions)).toEqual(["Seule"]);
      expect(layout.wires).toEqual([]);
    });
    const best = fullSchemaLayout(reduced, links);
    expect(Object.keys(best.positions)).toEqual(["Seule"]);
    expect(best.wires).toEqual([]);
  });

  it("donne une position et aucun trait pour une seule table liée à elle-même", () => {
    const tables = [makeTable("Boucle", [plain("a"), ref("parent", "Boucle")])];
    const { reduced, links } = prepare(tables);
    const layout = fullSchemaLayout(reduced, links);
    expect(Object.keys(layout.positions)).toEqual(["Boucle"]);
    expect(layout.wires).toEqual([]);
  });
});

describe("roundedPath", () => {
  const countOf = (d, letter) => d.split(" ").filter((token) => token === letter).length;

  it("commence par M au premier point et finit par L au dernier point", () => {
    const d = roundedPath([[10, 20], [60, 20], [60, 80], [120, 80]]);
    expect(d.startsWith("M 10 20")).toBe(true);
    expect(d.endsWith("L 120 80")).toBe(true);
  });

  it("finit par L au dernier point pour un tracé à deux points", () => {
    expect(roundedPath([[0, 0], [30, 40]])).toBe("M 0 0 L 30 40");
  });

  it("donne une courbe Q pour chaque vrai coin", () => {
    expect(countOf(roundedPath([[0, 0], [50, 0], [50, 50]]), "Q")).toBe(1);
    expect(countOf(roundedPath([[0, 0], [50, 0], [50, 50], [100, 50]]), "Q")).toBe(2);
    expect(countOf(roundedPath([[0, 0], [50, 0], [50, 50], [100, 50], [100, 100]]), "Q")).toBe(3);
  });

  it("ne donne ni NaN ni undefined pour une ligne droite", () => {
    const d = roundedPath([[0, 0], [50, 0], [100, 0]]);
    expect(d).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("ne donne ni NaN ni undefined pour un tronçon de longueur nulle", () => {
    [
      [[0, 0], [0, 0], [10, 0]],
      [[0, 0], [10, 0], [10, 0], [10, 10]],
      [[5, 5], [5, 5], [5, 5]],
      [[0, 0], [0.5, 0], [0.5, 10]],
    ].forEach((points) => {
      expect(roundedPath(points)).not.toMatch(/NaN|undefined|Infinity/);
    });
  });

  it("n'arrondit pas un coin dont les tronçons sont trop courts (pas de courbe Q)", () => {
    expect(countOf(roundedPath([[0, 0], [0.5, 0], [0.5, 10]]), "Q")).toBe(0);
  });

  it("donne un résultat accepté par svgPathToPdfOps, avec des nombres valides", () => {
    const paths = [
      roundedPath([[10, 20], [60, 20], [60, 80], [120, 80]]),
      roundedPath([[0, 0], [50, 0], [100, 0]]),
      roundedPath([[0, 0], [0, 0], [10, 0]]),
      roundedPath([[0, 0], [30, 40]]),
    ];
    paths.forEach((d) => {
      const ops = svgPathToPdfOps(d);
      expect(ops.length).toBeGreaterThan(0);
      expect(ops[0].op).toBe("m");
      ops.forEach((o) => {
        expect(["m", "l", "c"]).toContain(o.op);
        expect(o.c.every((n) => typeof n === "number" && Number.isFinite(n))).toBe(true);
      });
    });
    const corners = svgPathToPdfOps(roundedPath([[0, 0], [50, 0], [50, 50], [100, 50]]));
    expect(corners.filter((o) => o.op === "c")).toHaveLength(2);
  });

  it("donne des opérations valides pour tous les traits du petit modèle", () => {
    const { layout } = getResult(MODELS.length - 1, 3);
    expect(layout.wires.length).toBeGreaterThan(0);
    layout.wires.forEach((w) => {
      const ops = svgPathToPdfOps(roundedPath(w.points));
      expect(ops.length).toBeGreaterThan(0);
      expect(ops.every((o) => o.c.every((n) => Number.isFinite(n)))).toBe(true);
    });
  });
});
