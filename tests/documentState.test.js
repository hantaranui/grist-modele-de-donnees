import { describe, it, expect } from "vitest";
import { isEffectivelyEmpty, isUntouchedField } from "../src/data/documentState.js";
import { buildTablesFromGristMetadata } from "../src/data/gristSource.js";

describe("isEffectivelyEmpty", () => {
  it("un document sans aucune table est vide", () => {
    expect(isEffectivelyEmpty([])).toBe(true);
  });

  it("la table par défaut d'un document Grist neuf (A/B/C jamais typées) est traitée comme vide", () => {
    const tables = [
      {
        id: "Table1",
        fields: [
          { name: "A", type: "text", isGeneric: true },
          { name: "B", type: "text", isGeneric: true },
          { name: "C", type: "text", isGeneric: true }
        ]
      }
    ];
    expect(isEffectivelyEmpty(tables)).toBe(true);
  });

  it("une seule table mais avec au moins une colonne typée : plus vide", () => {
    const tables = [
      {
        id: "Table1",
        fields: [
          { name: "A", type: "text", isGeneric: true },
          { name: "B", type: "numeric" }
        ]
      }
    ];
    expect(isEffectivelyEmpty(tables)).toBe(false);
  });

  it("une seule table générique mais avec une description : plus vide (intention manifeste)", () => {
    const tables = [
      {
        id: "Table1",
        description: "Table de suivi",
        fields: [{ name: "A", type: "text", isGeneric: true }]
      }
    ];
    expect(isEffectivelyEmpty(tables)).toBe(false);
  });

  it("plusieurs tables : jamais considéré comme vide, même si toutes génériques", () => {
    const tables = [
      { id: "Table1", fields: [{ name: "A", type: "text", isGeneric: true }] },
      { id: "Table2", fields: [{ name: "A", type: "text", isGeneric: true }] }
    ];
    expect(isEffectivelyEmpty(tables)).toBe(false);
  });

  it("une seule table sans aucune colonne est traitée comme vide", () => {
    expect(isEffectivelyEmpty([{ id: "Table1", fields: [] }])).toBe(true);
  });
});

describe("isUntouchedField", () => {
  it("vrai pour une colonne de données jamais typée (isGeneric)", () => {
    expect(isUntouchedField({ name: "A", type: "text", isGeneric: true })).toBe(true);
  });

  it("vrai pour une colonne vide sans type choisi (isEmptyColumn, type text)", () => {
    expect(isUntouchedField({ name: "A", type: "text", isEmptyColumn: true })).toBe(true);
  });

  it("faux pour une colonne vide qui a reçu un type (isEmptyColumn, type date)", () => {
    expect(isUntouchedField({ name: "A", type: "date", isEmptyColumn: true })).toBe(false);
  });

  it("faux pour un champ texte sans aucune marque", () => {
    expect(isUntouchedField({ name: "A", type: "text" })).toBe(false);
  });
});

describe("isEffectivelyEmpty avec les lignes brutes d'un document Grist neuf", () => {
  // Colonne à l'état « colonne vide » de Grist : type "Any", isFormula vrai,
  // formule vide. overrides remplace une partie de ces valeurs.
  function rawColumn(colId, parentPos, overrides = {}) {
    return {
      id: parentPos,
      parentId: 1,
      parentPos,
      colId,
      type: "Any",
      label: colId,
      isFormula: true,
      formula: "",
      ...overrides
    };
  }

  // Document neuf : Table1 avec manualSort, A, B et C. bOverrides modifie la
  // colonne B ; extraColumns ajoute des colonnes à la fin.
  function buildNewDocument(bOverrides = {}, extraColumns = []) {
    const tableRows = [{ id: 1, tableId: "Table1", summarySourceTable: 0 }];
    const columnRows = [
      rawColumn("manualSort", 1, { type: "ManualSortPos", isFormula: false }),
      rawColumn("A", 2),
      rawColumn("B", 3, bOverrides),
      rawColumn("C", 4),
      ...extraColumns
    ];
    return buildTablesFromGristMetadata(tableRows, columnRows);
  }

  it("document neuf (A, B et C à l'état « colonne vide ») : vide", () => {
    const tables = buildNewDocument();
    expect(tables[0].fields.map((f) => f.name)).toEqual(["A", "B", "C"]);
    expect(isEffectivelyEmpty(tables)).toBe(true);
  });

  it("une colonne remplie (type Text, isFormula faux) : pas vide", () => {
    expect(isEffectivelyEmpty(buildNewDocument({ type: "Text", isFormula: false }))).toBe(false);
  });

  it("une colonne vide qui a reçu le type Date : pas vide", () => {
    expect(isEffectivelyEmpty(buildNewDocument({ type: "Date" }))).toBe(false);
  });

  it("une colonne avec une formule : pas vide", () => {
    expect(isEffectivelyEmpty(buildNewDocument({ formula: "TODAY()" }))).toBe(false);
  });

  it("une colonne renommée, même sans contenu : pas vide", () => {
    expect(isEffectivelyEmpty(buildNewDocument({ label: "Nom" }))).toBe(false);
  });

  it("une quatrième colonne vide D ajoutée : encore vide", () => {
    const tables = buildNewDocument({}, [rawColumn("D", 5)]);
    expect(tables[0].fields.map((f) => f.name)).toEqual(["A", "B", "C", "D"]);
    expect(isEffectivelyEmpty(tables)).toBe(true);
  });
});
