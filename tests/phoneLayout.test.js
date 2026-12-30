import { describe, it, expect } from "vitest";
import { stackLayout, stackOrder, stackWireRoutes, stackZoom } from "../src/phoneLayout.js";
import { lanePath } from "../src/geometry.js";
import { cardHeight } from "../src/layout.js";
import { CARD_W } from "../src/constants.js";

const table = (id, fieldCount) => ({ id, fields: Array.from({ length: fieldCount }, (_, i) => ({ name: `Champ${i}` })) });
const link = (key, from, fieldIndex, to, extra = {}) => ({ key, from, fieldIndex, to, kind: "ref", ...extra });

describe("stackZoom", () => {
  it.each([320, 360, 390, 412, 640])("à %i px de large, la pile ne dépasse jamais l'écran", (width) => {
    const { Livres } = stackLayout([table("Livres", 3)], width);
    expect(Livres.x).toBeGreaterThanOrEqual(34);
    expect((Livres.x + CARD_W + 12) * stackZoom(width)).toBeLessThanOrEqual(width + 0.001);
  });

  it("ne grossit pas au-delà de 140 %, et vaut 1 sans taille d'écran", () => {
    expect(stackZoom(760)).toBe(1.4);
    expect(stackZoom(0)).toBe(1);
  });
});

describe("stackLayout", () => {
  it("empile sans chevauchement, dans l'ordre reçu", () => {
    const tables = [table("Livres", 7), table("Exemplaires", 1), table("Adherents", 2)];
    const positions = stackLayout(tables, 390);
    for (let i = 1; i < tables.length; i += 1) {
      const above = tables[i - 1];
      expect(positions[tables[i].id].y).toBeGreaterThan(positions[above.id].y + cardHeight(above));
    }
  });
});

describe("stackOrder", () => {
  it("met d'abord la table liée au champ le plus bas, et en dernier celles qui visent le titre", () => {
    const connections = [
      link("a", "Livres", 1, "Auteurs"),
      link("b", "Livres", 5, "Editeurs"),
      link("c", "Adherents", 0, "Livres"),
      link("d", "Exemplaires", 0, "Livres", { bidirectional: true, toFieldIndex: 6 })
    ];
    const linked = ["Adherents", "Auteurs", "Editeurs", "Exemplaires"].map((id) => table(id, 1));
    expect(stackOrder(linked, connections, "Livres").map((t) => t.id)).toEqual([
      "Exemplaires", "Editeurs", "Auteurs", "Adherents"
    ]);
  });
});

describe("stackWireRoutes", () => {
  const positions = { Livres: { x: 34, y: 12 } };
  const lane = (routes, key) => routes.get(key).laneX;

  it("champ le plus bas : voie la plus proche ; liaisons vers le titre : une voie commune, à l'extérieur", () => {
    const routes = stackWireRoutes(
      [
        link("haut", "Livres", 1, "Auteurs"),
        link("bas", "Livres", 5, "Editeurs"),
        link("t1", "Adherents", 0, "Livres"),
        link("t2", "Exemplaires", 0, "Livres"),
        link("ailleurs", "Auteurs", 0, "Editeurs")
      ],
      positions,
      "Livres"
    );
    expect(lane(routes, "bas")).toBeGreaterThan(lane(routes, "haut"));
    expect(lane(routes, "haut")).toBeGreaterThan(lane(routes, "t1"));
    expect(lane(routes, "t1")).toBe(lane(routes, "t2"));
    expect(routes.has("ailleurs")).toBe(false);
  });

  it("même avec beaucoup de liaisons, les voies restent dans la marge de gauche", () => {
    const connections = Array.from({ length: 12 }, (_, i) => link(`l${i}`, "Livres", i, `T${i}`));
    const lanes = [...stackWireRoutes(connections, positions, "Livres").values()].map((r) => r.laneX);
    expect(new Set(lanes.map((x) => x.toFixed(2))).size).toBe(12);
    expect(Math.min(...lanes)).toBeGreaterThan(0);
    expect(Math.max(...lanes)).toBeLessThan(34);
  });

  it("sans table choisie affichée : aucune route", () => {
    expect(stackWireRoutes([], {}, "Livres").size).toBe(0);
  });
});

describe("lanePath", () => {
  it("part de la première carte, suit la voie, arrive sur la seconde", () => {
    const d = lanePath({ x: 34, y: 50 }, { x: 34, y: 200 }, "reflist", 10);
    expect(d.startsWith("M 34 50 L 18 50")).toBe(true);
    expect(d).toContain("L 10 192");
    expect(d).toContain("L 34 200");
    expect(d).not.toContain("NaN");
  });
});
