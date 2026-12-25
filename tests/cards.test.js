import { describe, it, expect } from "vitest";
import { fieldRowHTML, renderCards } from "../src/render/cards.js";

describe("fieldRowHTML", () => {
  it("champ simple : pas de classe is-ref, pas de badge formule", () => {
    const html = fieldRowHTML("Livres", { name: "Titre", type: "text" }, 0);
    expect(html).not.toContain("is-ref");
    expect(html).not.toContain("ftag");
    expect(html).toContain("Titre");
  });

  it("champ référence : porte la classe is-ref et le lien vers la cible", () => {
    const html = fieldRowHTML("Utilisateurs", { name: "Abonnement", type: "ref", ref: "Abonnement" }, 3);
    expect(html).toContain('class="field-row is-ref"');
    expect(html).toContain('data-jump="Abonnement"');
  });

  it("champ formule : affiche le badge ƒx", () => {
    const html = fieldRowHTML("Abonnement", { name: "JoursRestants", type: "numeric", formula: "x" }, 5);
    expect(html).toContain("ftag");
  });

  it("échappe un nom de champ malveillant (label Grist = texte libre non fiable)", () => {
    const html = fieldRowHTML("Livres", { name: `"><img src=x onerror=alert(1)>`, type: "text" }, 0);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("échappe la table cible d'une référence, y compris dans l'attribut data-jump", () => {
    const html = fieldRowHTML("Utilisateurs", { name: "Ref", type: "ref", ref: `"><script>alert(1)</script>` }, 0);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("champ avec description : porte la classe has-desc", () => {
    const html = fieldRowHTML("Livres", { name: "Titre", type: "text", description: "Le titre affiché." }, 0);
    expect(html).toContain("has-desc");
  });

  it("champ sans description : pas de classe has-desc", () => {
    const html = fieldRowHTML("Livres", { name: "Titre", type: "text" }, 0);
    expect(html).not.toContain("has-desc");
  });

  it("référence cassée : porte la classe is-broken-ref et un badge dédié, pas de lien data-jump", () => {
    const html = fieldRowHTML(
      "Ecoles_Partenaires",
      { name: "AncienneOffre", type: "ref", ref: "Offres_Archivees", brokenRef: true },
      0
    );
    expect(html).toContain("is-broken-ref");
    expect(html).toContain("fref-broken");
    expect(html).not.toContain("data-jump");
  });

  it("référence valide : pas de classe is-broken-ref", () => {
    const html = fieldRowHTML("Utilisateurs", { name: "Abonnement", type: "ref", ref: "Abonnement" }, 0);
    expect(html).not.toContain("is-broken-ref");
  });

  it("champ brouillon : porte la classe is-staged et un bouton de retrait", () => {
    const html = fieldRowHTML("Utilisateurs", { name: "Age", type: "int", isStaged: true }, 0);
    expect(html).toContain("is-staged");
    expect(html).toContain("staged-remove-field");
  });

  it("champ non brouillon : pas de bouton de retrait", () => {
    const html = fieldRowHTML("Utilisateurs", { name: "Age", type: "int" }, 0);
    expect(html).not.toContain("staged-remove-field");
  });

  it("échappe la table cible d'une référence cassée", () => {
    const html = fieldRowHTML(
      "A",
      { name: "X", type: "ref", ref: `"><script>alert(1)</script>`, brokenRef: true },
      0
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("renderCards — étoile de la carte", () => {
  // Affiche une seule carte « Livres » et la renvoie. Sans linkCounts, le
  // dernier paramètre de renderCards n'est pas transmis du tout.
  function renderLivres({ group, linkCounts } = {}) {
    const canvas = document.createElement("div");
    const table = { id: "Livres", fields: [{ name: "Titre", type: "text" }] };
    if (group !== undefined) table.group = group;
    const args = [canvas, [table], { Livres: { x: 0, y: 0 } }];
    if (linkCounts) args.push(new Set(), false, linkCounts);
    renderCards(...args);
    return canvas.querySelector(".table-card");
  }

  const starSize = (card) => card.style.getPropertyValue("--star-size");
  const groupColor = (card) => card.style.getPropertyValue("--group-color");

  // Tailles écrites en clair : une erreur dans STAR_SIZES doit être vue.
  it.each([
    [0, "5px"],
    [1, "7px"],
    [2, "9px"],
    [3, "11px"],
    [4, "13px"],
    [10, "13px"]
  ])("nombre de liaisons %i : la taille de l'étoile vaut %s", (count, expected) => {
    expect(starSize(renderLivres({ linkCounts: new Map([["Livres", count]]) }))).toBe(expected);
  });

  it("sans le dernier paramètre, la taille de l'étoile vaut 5px", () => {
    expect(starSize(renderLivres())).toBe("5px");
  });

  it("une table absente de la Map a une étoile de 5px", () => {
    expect(starSize(renderLivres({ linkCounts: new Map([["Exemplaires", 3]]) }))).toBe("5px");
  });

  it.each([
    ["Comptes", "var(--group-comptes)"],
    ["Contenu", "var(--group-contenu)"],
    ["Modules", "var(--group-modules)"],
    ["Système", "var(--group-systeme)"]
  ])("groupe %s : la couleur de l'étoile vaut %s", (group, expected) => {
    expect(groupColor(renderLivres({ group }))).toBe(expected);
  });

  it("groupe inconnu : l'étoile prend la couleur du texte", () => {
    expect(groupColor(renderLivres({ group: "Inconnu" }))).toBe("var(--text)");
  });

  it("groupe absent : l'étoile prend la couleur du texte", () => {
    expect(groupColor(renderLivres())).toBe("var(--text)");
  });

  it("l'étoile est cachée aux lecteurs d'écran", () => {
    expect(renderLivres().querySelector(".dot").getAttribute("aria-hidden")).toBe("true");
  });
});
