import { describe, it, expect } from "vitest";
import { tableSearchResult, matchingTableIds, summarizeMatches, applySearchToCards } from "../src/search.js";
import { TABLES, tableById, defaultPositions } from "../src/data/tables.js";
import { renderCards } from "../src/render/cards.js";
import { createDraftTableCard } from "../src/render/draftCard.js";

const table = {
  id: "Livres",
  fields: [{ name: "Titre", type: "text" }, { name: "Code", type: "text" }, { name: "NbPages", type: "numeric" }]
};

describe("tableSearchResult", () => {
  it("requête vide : aucun champ surligné, table non estompée", () => {
    const result = tableSearchResult(table, "");
    expect(result).toEqual({ tableMatch: true, matchedFields: new Set(), dim: false });
  });

  it("match sur le nom de la table : non estompée même sans champ correspondant", () => {
    const result = tableSearchResult(table, "livr");
    expect(result.tableMatch).toBe(true);
    expect(result.dim).toBe(false);
  });

  it("match sur un nom de champ : ce champ est retenu, la table n'est pas estompée", () => {
    const result = tableSearchResult(table, "code");
    expect(result.tableMatch).toBe(false);
    expect(result.matchedFields).toEqual(new Set(["Code"]));
    expect(result.dim).toBe(false);
  });

  it("aucun match ni sur la table ni sur un champ : la table est estompée", () => {
    const result = tableSearchResult(table, "zzz");
    expect(result.dim).toBe(true);
  });

  it("la recherche ignore la casse", () => {
    const result = tableSearchResult(table, "TITRE");
    expect(result.matchedFields).toEqual(new Set(["Titre"]));
  });

  it("match sur une formule : le champ est retenu même si son nom ne correspond pas", () => {
    const withFormula = {
      id: "Abonnement",
      fields: [{ name: "JoursRestants", type: "int", formula: "rec.DateExpiration - TODAY()" }]
    };
    const result = tableSearchResult(withFormula, "today");
    expect(result.matchedFields).toEqual(new Set(["JoursRestants"]));
    expect(result.dim).toBe(false);
  });

  it("match sur une description de champ : le champ est retenu", () => {
    const withDescription = {
      id: "Utilisateurs",
      fields: [{ name: "Abonnement", type: "ref", description: "L'abonnement individuel de l'utilisateur." }]
    };
    const result = tableSearchResult(withDescription, "individuel");
    expect(result.matchedFields).toEqual(new Set(["Abonnement"]));
  });

  it("match sur une description de table : la table n'est pas estompée sans champ correspondant", () => {
    const withDescription = {
      id: "Utilisateurs",
      description: "Un compte adhérent créé à l'accueil de la bibliothèque.",
      fields: [{ name: "Nom", type: "text" }]
    };
    const result = tableSearchResult(withDescription, "accueil");
    expect(result.tableMatch).toBe(true);
    expect(result.matchedFields).toEqual(new Set());
    expect(result.dim).toBe(false);
  });
});

describe("matchingTableIds", () => {
  it("recherche vide ou faite d'espaces : ensemble vide", () => {
    expect(matchingTableIds(TABLES, "")).toEqual(new Set());
    expect(matchingTableIds(TABLES, "   ")).toEqual(new Set());
  });

  it("renvoie les tables trouvées par leur nom ou par un champ, et pas les autres", () => {
    // Livres : par son nom. Adherents (LivresEmpruntes) et Exemplaires (Livre) :
    // par un champ.
    expect(matchingTableIds(TABLES, "livre")).toEqual(new Set(["Livres", "Adherents", "Exemplaires"]));
  });
});

describe("summarizeMatches", () => {
  it("recherche vide : les tables sont renvoyées telles quelles", () => {
    expect(summarizeMatches(TABLES, "")).toBe(TABLES);
    expect(summarizeMatches(TABLES, "   ")).toBe(TABLES);
  });

  it("table trouvée par un champ : seul ce champ est gardé et les comptes de champs sont justes", () => {
    const livres = tableById(TABLES, "Livres");
    const [result] = summarizeMatches([livres], "prix");
    expect(result.id).toBe("Livres");
    expect(result.fields.map((f) => f.name)).toEqual(["Prix"]);
    expect(result.hiddenFieldCount).toBe(livres.fields.length - 1);
    expect(result.totalFieldCount).toBe(livres.fields.length);
  });

  it("table trouvée seulement par son nom : zéro champ, tous les champs sont comptés comme masqués", () => {
    const livres = tableById(TABLES, "Livres");
    const [result] = summarizeMatches([livres], "livres");
    expect(result.fields).toEqual([]);
    expect(result.hiddenFieldCount).toBe(livres.fields.length);
    expect(result.totalFieldCount).toBe(livres.fields.length);
  });

  it("table dont tous les champs sont trouvés : renvoyée telle quelle, sans hiddenFieldCount", () => {
    const rayon = {
      id: "Rayon_Jeunesse",
      fields: [{ name: "Titre", type: "text" }, { name: "SousTitre", type: "text" }]
    };
    const [result] = summarizeMatches([rayon], "titre");
    expect(result).toBe(rayon);
    expect(result).not.toHaveProperty("hiddenFieldCount");
  });

  it("table non trouvée : renvoyée telle quelle, sans hiddenFieldCount", () => {
    const abonnements = tableById(TABLES, "Abonnements");
    const [result] = summarizeMatches([abonnements], "prix");
    expect(result).toBe(abonnements);
    expect(result).not.toHaveProperty("hiddenFieldCount");
  });

  it("ne modifie pas les tables reçues", () => {
    const tables = JSON.parse(JSON.stringify(TABLES));
    summarizeMatches(tables, "prix");
    summarizeMatches(tables, "livres");
    expect(tables).toEqual(TABLES);
  });
});

describe("applySearchToCards", () => {
  // Vraies cartes de la bibliothèque de démonstration, dans un canvas isolé.
  function makeCanvas() {
    const canvas = document.createElement("div");
    renderCards(canvas, TABLES, defaultPositions(TABLES));
    return canvas;
  }

  function cardOf(canvas, tableId) {
    return canvas.querySelector(`.table-card[data-id="${tableId}"]`);
  }

  function matchedNames(canvas) {
    return [...canvas.querySelectorAll(".field-row.is-match")].map((row) => row.dataset.field);
  }

  it("le champ trouvé reçoit la classe is-match et la table non trouvée est estompée", () => {
    const canvas = makeCanvas();
    applySearchToCards(canvas, TABLES, "prix");
    expect(matchedNames(canvas)).toEqual(["Prix"]);
    expect(cardOf(canvas, "Livres").style.opacity).toBe("");
    expect(cardOf(canvas, "Abonnements").style.opacity).toBe("0.28");
  });

  it("une recherche vide retire la classe is-match et l'opacité", () => {
    const canvas = makeCanvas();
    applySearchToCards(canvas, TABLES, "prix");
    // Vérifie d'abord qu'il y a bien quelque chose à retirer.
    expect(matchedNames(canvas)).toEqual(["Prix"]);
    expect(cardOf(canvas, "Abonnements").style.opacity).toBe("0.28");

    applySearchToCards(canvas, TABLES, "");
    expect(matchedNames(canvas)).toEqual([]);
    canvas.querySelectorAll(".table-card").forEach((card) => expect(card.style.opacity).toBe(""));
  });

  it("le formulaire « Nouvelle table » (carte sans table associée) est ignoré et les cartes suivantes sont traitées", () => {
    const canvas = makeCanvas();
    const draft = createDraftTableCard({ x: 0, y: 0 });
    canvas.prepend(draft); // avant toutes les autres cartes
    const draftBefore = draft.outerHTML;

    expect(() => applySearchToCards(canvas, TABLES, "prix")).not.toThrow();
    expect(draft.outerHTML).toBe(draftBefore);
    expect(matchedNames(canvas)).toEqual(["Prix"]);
    expect(cardOf(canvas, "Abonnements").style.opacity).toBe("0.28");
  });
});
