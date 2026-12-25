import { describe, it, expect, beforeEach } from "vitest";
import { renderLegend } from "../src/render/legend.js";

const STAR_SENTENCE = "Plus l'étoile est grande, plus la table a de liaisons";

describe("renderLegend", () => {
  let legendBody;

  beforeEach(() => {
    legendBody = document.createElement("div");
    renderLegend(legendBody);
  });

  it("la phrase sur la taille de l'étoile est présente une seule fois", () => {
    expect(legendBody.textContent.split(STAR_SENTENCE)).toHaveLength(2); // 1 présence = 2 morceaux
  });

  it("appeler renderLegend deux fois ne double pas les lignes", () => {
    const firstCount = legendBody.querySelectorAll(".legend-item").length;
    expect(firstCount).toBeGreaterThan(0);
    renderLegend(legendBody);
    expect(legendBody.querySelectorAll(".legend-item")).toHaveLength(firstCount);
  });

  it("les étoiles d'exemple sont cachées aux lecteurs d'écran", () => {
    const samples = legendBody.querySelectorAll(".star-sample");
    expect(samples).toHaveLength(1);
    expect(samples[0].querySelectorAll("i")).toHaveLength(2); // une petite et une grande étoile
    expect(samples[0].getAttribute("aria-hidden")).toBe("true");
  });
});
