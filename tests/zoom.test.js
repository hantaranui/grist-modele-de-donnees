import { describe, it, expect } from "vitest";
import {
  clampZoom,
  computeFitZoom,
  computeFocusZoom,
  needsFocusSummary,
  FOCUS_MIN_ZOOM,
  tablesBounds,
  wheelZoomFactor,
  MIN_ZOOM,
  WHEEL_DELTA_MAX,
  WHEEL_ZOOM_SENSITIVITY
} from "../src/zoom.js";

describe("wheelZoomFactor", () => {
  it("renvoie 1 quand deltaY est nul (pas de changement)", () => {
    expect(wheelZoomFactor(0)).toBe(1);
  });

  it("agrandit (facteur > 1) quand deltaY est négatif", () => {
    expect(wheelZoomFactor(-5)).toBeGreaterThan(1);
  });

  it("réduit (facteur < 1) quand deltaY est positif", () => {
    const f = wheelZoomFactor(5);
    expect(f).toBeLessThan(1);
    expect(f).toBeGreaterThan(0);
  });

  it("un aller-retour (deltaY puis -deltaY) revient à la même valeur", () => {
    const f = wheelZoomFactor(7) * wheelZoomFactor(-7);
    expect(f).toBeCloseTo(1, 10);
    expect(1.5 * f).toBeCloseTo(1.5, 10);
  });

  it("un très grand deltaY positif ne dépasse pas la limite par événement", () => {
    expect(wheelZoomFactor(100000)).toBeCloseTo(Math.exp(-WHEEL_DELTA_MAX * WHEEL_ZOOM_SENSITIVITY), 10);
    expect(wheelZoomFactor(100000)).toBe(wheelZoomFactor(WHEEL_DELTA_MAX));
  });

  it("un très grand deltaY négatif ne dépasse pas la limite par événement", () => {
    expect(wheelZoomFactor(-100000)).toBe(wheelZoomFactor(-WHEEL_DELTA_MAX));
  });

  it("le changement reste de 10,6 % au plus par événement, même avec des valeurs extrêmes", () => {
    [-1e9, -1000, -WHEEL_DELTA_MAX, 0, WHEEL_DELTA_MAX, 1000, 1e9].forEach((d) => {
      const f = wheelZoomFactor(d);
      expect(f).toBeLessThanOrEqual(1.106);
      expect(f).toBeGreaterThanOrEqual(1 / 1.106);
    });
  });

  it("mode lignes (deltaMode 1) : une ligne pèse plus qu'un pixel", () => {
    expect(wheelZoomFactor(0.1, 1)).toBeLessThan(wheelZoomFactor(0.1, 0));
    expect(wheelZoomFactor(-0.1, 1)).toBeGreaterThan(wheelZoomFactor(-0.1, 0));
  });

  it("mode lignes : une seule ligne est déjà plafonnée à la limite", () => {
    expect(wheelZoomFactor(1, 1)).toBe(wheelZoomFactor(WHEEL_DELTA_MAX, 0));
  });

  it("mode pages (deltaMode 2) : une page est plafonnée à la limite", () => {
    expect(wheelZoomFactor(1, 2)).toBe(wheelZoomFactor(WHEEL_DELTA_MAX, 0));
    expect(wheelZoomFactor(-1, 2)).toBe(wheelZoomFactor(-WHEEL_DELTA_MAX, 0));
  });

  it("mode pages : renvoie 1 quand deltaY est nul", () => {
    expect(wheelZoomFactor(0, 2)).toBe(1);
  });

  it("un petit deltaY donne un changement plus petit qu'un grand", () => {
    const petit = Math.abs(Math.log(wheelZoomFactor(1)));
    const grand = Math.abs(Math.log(wheelZoomFactor(8)));
    expect(petit).toBeGreaterThan(0);
    expect(petit).toBeLessThan(grand);
  });
});

describe("clampZoom", () => {
  it("laisse passer une valeur dans la plage autorisée", () => {
    expect(clampZoom(1.5)).toBe(1.5);
  });
  it("plafonne au maximum", () => {
    expect(clampZoom(10)).toBeLessThanOrEqual(2.5);
  });
  it("plafonne au minimum", () => {
    expect(clampZoom(0)).toBe(MIN_ZOOM);
  });
});

describe("tablesBounds", () => {
  it("calcule la boîte englobante à partir des positions et hauteurs de cartes", () => {
    const tables = [
      { id: "A", fields: [{ name: "f1" }, { name: "f2" }] },
      { id: "B", fields: [{ name: "f1" }] }
    ];
    const positions = { A: { x: 0, y: 0 }, B: { x: 300, y: 50 } };
    const cardHeightFn = (t) => 40 + t.fields.length * 10;
    const bounds = tablesBounds(tables, positions, 200, cardHeightFn);
    expect(bounds).toEqual({ minX: 0, minY: 0, maxX: 500, maxY: 100 });
  });
});

describe("computeFitZoom", () => {
  it("réduit le zoom quand le contenu dépasse le viewport", () => {
    const bounds = { minX: 0, minY: 0, maxX: 2000, maxY: 1000 };
    const zoom = computeFitZoom(bounds, { width: 1000, height: 800 });
    expect(zoom).toBeLessThan(1);
  });

  it("ne dépasse jamais 100% même si le contenu est petit", () => {
    const bounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    const zoom = computeFitZoom(bounds, { width: 2000, height: 2000 });
    expect(zoom).toBe(1);
  });

  it("renvoie 1 pour un contenu vide (boîte dégénérée)", () => {
    const bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    expect(computeFitZoom(bounds, { width: 1000, height: 800 })).toBe(1);
  });
});

describe("needsFocusSummary", () => {
  const viewport = { width: 1085, height: 605 };

  it("faux pour l'exemple Livres (936 × 980 px dans 1085 × 605 px)", () => {
    expect(needsFocusSummary({ minX: 0, minY: 0, maxX: 936, maxY: 980 }, viewport)).toBe(false);
  });

  it("vrai pour l'exemple Exemplaires (936 × 2672 px dans 1085 × 605 px)", () => {
    expect(needsFocusSummary({ minX: 0, minY: 0, maxX: 936, maxY: 2672 }, viewport)).toBe(true);
  });

  it("faux quand le zoom d'ajustement vaut exactement FOCUS_MIN_ZOOM", () => {
    // Hauteur utile = 605 - 60 (marge) = 545 px ; 545 / 1090 = 0,5 pile.
    const maxY = (viewport.height - 60) / FOCUS_MIN_ZOOM;
    const bounds = { minX: 0, minY: 0, maxX: 936, maxY };
    expect(computeFitZoom(bounds, viewport)).toBe(FOCUS_MIN_ZOOM);
    expect(needsFocusSummary(bounds, viewport)).toBe(false);
  });
});

describe("computeFocusZoom", () => {
  it("ne descend jamais sous FOCUS_MIN_ZOOM, même pour un schéma immense", () => {
    const bounds = { minX: 0, minY: 0, maxX: 50000, maxY: 50000 };
    expect(computeFocusZoom(bounds, { width: 800, height: 600 })).toBe(FOCUS_MIN_ZOOM);
  });

  it("ne dépasse jamais 1, même pour un petit schéma dans une grande zone", () => {
    const bounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    expect(computeFocusZoom(bounds, { width: 3000, height: 3000 })).toBe(1);
  });

  it("reste entre FOCUS_MIN_ZOOM et 1 pour des tailles variées", () => {
    [100, 500, 1000, 2000, 10000].forEach((size) => {
      const z = computeFocusZoom({ minX: 0, minY: 0, maxX: size, maxY: size }, { width: 1085, height: 605 });
      expect(z).toBeGreaterThanOrEqual(FOCUS_MIN_ZOOM);
      expect(z).toBeLessThanOrEqual(1);
    });
  });

  it("exemple Livres dans une zone de 1085 × 605 px : entre 0,55 et 0,56", () => {
    // 3 colonnes de 232 px et 2 écarts de 120 px de large, 980 px de haut.
    const bounds = { minX: 0, minY: 0, maxX: 3 * 232 + 2 * 120, maxY: 980 };
    const z = computeFocusZoom(bounds, { width: 1085, height: 605 });
    expect(z).toBeGreaterThanOrEqual(0.55);
    expect(z).toBeLessThanOrEqual(0.56);
  });

  it("renvoie 1 pour une boîte dégénérée (aucune table)", () => {
    expect(computeFocusZoom({ minX: 0, minY: 0, maxX: 0, maxY: 0 }, { width: 1000, height: 800 })).toBe(1);
  });
});
