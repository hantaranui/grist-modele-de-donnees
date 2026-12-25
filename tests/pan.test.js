import { describe, it, expect } from "vitest";
import { isDrag, panScroll, DRAG_THRESHOLD } from "../src/pan.js";

describe("isDrag", () => {
  it("aucun mouvement : ce n'est pas un glissement", () => {
    expect(isDrag(100, 100, 100, 100)).toBe(false);
  });

  it("juste au seuil : c'est encore un clic", () => {
    expect(isDrag(100, 100, 100 + DRAG_THRESHOLD, 100)).toBe(false);
  });

  it("juste au-dessus du seuil : c'est un glissement", () => {
    expect(isDrag(100, 100, 100 + DRAG_THRESHOLD + 0.01, 100)).toBe(true);
  });

  it("mouvement vers la gauche ou le haut au-dessus du seuil : glissement", () => {
    expect(isDrag(100, 100, 100 - DRAG_THRESHOLD - 1, 100)).toBe(true);
    expect(isDrag(100, 100, 100, 100 - DRAG_THRESHOLD - 1)).toBe(true);
  });

  it("diagonale : la distance réelle compte (3 px en x et 3 px en y dépassent le seuil)", () => {
    // 2 px en x et 2 px en y : distance ~2,83, sous le seuil
    expect(isDrag(0, 0, 2, 2)).toBe(false);
    // 3 px en x et 3 px en y : distance ~4,24, au-dessus du seuil
    expect(isDrag(0, 0, DRAG_THRESHOLD, DRAG_THRESHOLD)).toBe(true);
  });
});

describe("panScroll", () => {
  const start = { x: 200, y: 200, scrollLeft: 500, scrollTop: 400 };

  it("tirer vers la droite fait reculer le défilement horizontal", () => {
    expect(panScroll(start, 250, 200)).toEqual({ scrollLeft: 450, scrollTop: 400 });
  });

  it("tirer vers la gauche fait avancer le défilement horizontal", () => {
    expect(panScroll(start, 150, 200)).toEqual({ scrollLeft: 550, scrollTop: 400 });
  });

  it("tirer vers le bas fait reculer le défilement vertical", () => {
    expect(panScroll(start, 200, 230)).toEqual({ scrollLeft: 500, scrollTop: 370 });
  });

  it("tirer vers le haut fait avancer le défilement vertical", () => {
    expect(panScroll(start, 200, 170)).toEqual({ scrollLeft: 500, scrollTop: 430 });
  });

  it("aucun mouvement : le défilement ne change pas", () => {
    expect(panScroll(start, start.x, start.y)).toEqual({ scrollLeft: 500, scrollTop: 400 });
  });

  it("le résultat n'est jamais négatif", () => {
    const r = panScroll(start, 200 + 9999, 200 + 9999);
    expect(r.scrollLeft).toBe(0);
    expect(r.scrollTop).toBe(0);
  });

  it("le résultat n'est jamais négatif depuis un défilement à zéro", () => {
    const r = panScroll({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 }, 50, 50);
    expect(r.scrollLeft).toBe(0);
    expect(r.scrollTop).toBe(0);
  });

  it("l'objet start n'est pas modifié", () => {
    const copie = { ...start };
    const r = panScroll(start, 10, 20);
    expect(start).toEqual(copie);
    expect(r).not.toBe(start);
  });
});
