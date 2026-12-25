import { describe, it, expect, beforeEach } from "vitest";
import { applyFocusStyles, focusTableIds, focusLinkedTablesOrdered, summarizeLinkedTables } from "../src/focus.js";
import { buildConnections } from "../src/data/connections.js";

const connections = [{ key: "A.ref", from: "A", to: "B" }];

function makeCanvas(ids) {
  const canvas = document.createElement("div");
  ids.forEach((id) => {
    const card = document.createElement("div");
    card.className = "table-card";
    card.dataset.id = id;
    canvas.appendChild(card);
  });
  return canvas;
}

function classesOf(canvas, id) {
  return [...canvas.querySelector(`[data-id="${id}"]`).classList];
}

describe("focusTableIds", () => {
  it("renvoie la table choisie et ses tables liées, dans les deux sens", () => {
    const links = [
      { key: "A.x", from: "A", to: "B" },
      { key: "C.y", from: "C", to: "A" }
    ];
    expect(focusTableIds(links, "A")).toEqual(new Set(["A", "B", "C"]));
  });

  it("depuis la table cible, retrouve aussi la table source", () => {
    expect(focusTableIds(connections, "B")).toEqual(new Set(["A", "B"]));
  });

  it("une table sans liaison est renvoyée seule", () => {
    expect(focusTableIds(connections, "Z")).toEqual(new Set(["Z"]));
  });

  it("une liste de liaisons vide renvoie seulement la table choisie", () => {
    expect(focusTableIds([], "A")).toEqual(new Set(["A"]));
  });

  it("une table liée à elle-même n'apparaît qu'une fois", () => {
    const links = [{ key: "A.parent", from: "A", to: "A" }];
    const ids = focusTableIds(links, "A");
    expect(ids.size).toBe(1);
    expect(ids.has("A")).toBe(true);
  });

  it("ne renvoie pas les tables sans lien avec la table choisie", () => {
    const links = [
      { key: "A.x", from: "A", to: "B" },
      { key: "C.y", from: "C", to: "D" }
    ];
    expect(focusTableIds(links, "A")).toEqual(new Set(["A", "B"]));
  });
});

describe("focusLinkedTablesOrdered", () => {
  const makeTables = (...ids) => ids.map((id) => ({ id }));
  const idsOf = (result) => result.map((t) => t.id);

  it("classe les tables liées selon la position du champ de liaison dans la table choisie", () => {
    const tables = makeTables("A", "B", "C", "D");
    const links = [
      { key: "A.c", from: "A", to: "C", fieldIndex: 2 },
      { key: "A.b", from: "A", to: "B", fieldIndex: 0 },
      { key: "A.d", from: "A", to: "D", fieldIndex: 1 }
    ];
    expect(idsOf(focusLinkedTablesOrdered(tables, links, "A"))).toEqual(["B", "D", "C"]);
  });

  it("les liaisons entrantes sans champ miroir passent après les liaisons sortantes", () => {
    const tables = makeTables("A", "B", "X");
    const links = [
      { key: "X.a", from: "X", to: "A", fieldIndex: 0 },
      { key: "A.b", from: "A", to: "B", fieldIndex: 9 }
    ];
    expect(idsOf(focusLinkedTablesOrdered(tables, links, "A"))).toEqual(["B", "X"]);
  });

  it("les liaisons entrantes sont classées par ordre alphabétique français (É près de E)", () => {
    const tables = makeTables("A", "Zoo", "Écoles", "Abeilles", "Eau");
    const links = [
      { key: "Zoo.a", from: "Zoo", to: "A", fieldIndex: 0 },
      { key: "Écoles.a", from: "Écoles", to: "A", fieldIndex: 0 },
      { key: "Abeilles.a", from: "Abeilles", to: "A", fieldIndex: 0 },
      { key: "Eau.a", from: "Eau", to: "A", fieldIndex: 0 }
    ];
    expect(idsOf(focusLinkedTablesOrdered(tables, links, "A"))).toEqual(["Abeilles", "Eau", "Écoles", "Zoo"]);
  });

  it("deux champs à la même position : ordre alphabétique", () => {
    const tables = makeTables("A", "Zèbres", "Abeilles");
    const links = [
      { key: "A.z", from: "A", to: "Zèbres", fieldIndex: 1 },
      { key: "A.a", from: "A", to: "Abeilles", fieldIndex: 1 }
    ];
    expect(idsOf(focusLinkedTablesOrdered(tables, links, "A"))).toEqual(["Abeilles", "Zèbres"]);
  });

  it("une liaison entrante bidirectionnelle est classée selon son champ miroir (toFieldIndex)", () => {
    const tables = makeTables("A", "Y", "Z");
    const links = [
      { key: "A.z", from: "A", to: "Z", fieldIndex: 3 },
      { key: "Y.a", from: "Y", to: "A", fieldIndex: 0, bidirectional: true, toFieldIndex: 1 }
    ];
    expect(idsOf(focusLinkedTablesOrdered(tables, links, "A"))).toEqual(["Y", "Z"]);
  });

  it("chaque table liée n'apparaît qu'une fois, avec son champ le plus haut", () => {
    const tables = makeTables("A", "B", "C");
    const links = [
      { key: "A.b2", from: "A", to: "B", fieldIndex: 4 },
      { key: "A.c", from: "A", to: "C", fieldIndex: 2 },
      { key: "A.b1", from: "A", to: "B", fieldIndex: 1 },
      { key: "B.a", from: "B", to: "A", fieldIndex: 0 }
    ];
    const result = focusLinkedTablesOrdered(tables, links, "A");
    expect(idsOf(result)).toEqual(["B", "C"]);
  });

  it("la table choisie est absente du résultat, même liée à elle-même", () => {
    const tables = makeTables("A", "B");
    const links = [
      { key: "A.parent", from: "A", to: "A", fieldIndex: 0 },
      { key: "A.b", from: "A", to: "B", fieldIndex: 1 }
    ];
    expect(idsOf(focusLinkedTablesOrdered(tables, links, "A"))).toEqual(["B"]);
  });

  it("renvoie les objets table d'origine", () => {
    const tables = makeTables("A", "B");
    const result = focusLinkedTablesOrdered(tables, [{ key: "A.b", from: "A", to: "B", fieldIndex: 0 }], "A");
    expect(result[0]).toBe(tables[1]);
  });

  it("ignore une liaison vers une table absente de la liste", () => {
    const tables = makeTables("A", "B");
    const links = [
      { key: "A.q", from: "A", to: "Inconnue", fieldIndex: 0 },
      { key: "A.b", from: "A", to: "B", fieldIndex: 1 }
    ];
    expect(idsOf(focusLinkedTablesOrdered(tables, links, "A"))).toEqual(["B"]);
  });

  it("ignore les liaisons qui ne touchent pas la table choisie", () => {
    const tables = makeTables("A", "B", "C");
    const links = [{ key: "B.c", from: "B", to: "C", fieldIndex: 0 }];
    expect(focusLinkedTablesOrdered(tables, links, "A")).toEqual([]);
  });

  it("renvoie une liste vide sans aucune liaison", () => {
    expect(focusLinkedTablesOrdered(makeTables("A"), [], "A")).toEqual([]);
  });
});

describe("summarizeLinkedTables", () => {
  const text = (name) => ({ name, type: "text" });
  const ref = (name, to, reverseField) => ({ name, type: "ref", ref: to, ...(reverseField ? { reverseField } : {}) });

  // A = table choisie. B : source (liaison vers A, plus un champ vers C et 2 champs texte).
  // T : cible d'une liaison simple. M : cible d'une liaison bidirectionnelle.
  // C : source dont le seul champ est la liaison vers A (rien à retirer).
  function makeTables() {
    return [
      {
        id: "A",
        fields: [text("nom"), ref("versT", "T"), ref("versM", "M", { table: "M", name: "retour" }), text("note")]
      },
      { id: "B", fields: [text("titre"), ref("versA", "A"), ref("versC", "C"), text("remarque")] },
      { id: "T", fields: [text("libelle"), text("code")] },
      { id: "M", fields: [text("label"), ref("retour", "A", { table: "A", name: "versM" }), text("autre")] },
      { id: "C", fields: [ref("versA", "A")] }
    ];
  }
  const idsOf = (tables) => tables.map((t) => t.id);
  const fieldNames = (table) => table.fields.map((f) => f.name);
  const byId = (tables, id) => tables.find((t) => t.id === id);

  function summarize() {
    const tables = makeTables();
    return summarizeLinkedTables(tables, buildConnections(tables), "A");
  }

  it("laisse la table choisie inchangée (même objet)", () => {
    const tables = makeTables();
    const result = summarizeLinkedTables(tables, buildConnections(tables), "A");
    expect(byId(result, "A")).toBe(tables[0]);
    expect(byId(result, "A").hiddenFieldCount).toBeUndefined();
  });

  it("garde l'ordre des tables reçu", () => {
    expect(idsOf(summarize())).toEqual(["A", "B", "T", "M", "C"]);
  });

  it("ne modifie pas les tables ni les liaisons reçues", () => {
    const tables = makeTables();
    const links = buildConnections(tables);
    const tablesCopy = JSON.parse(JSON.stringify(tables));
    const linksCopy = JSON.parse(JSON.stringify(links));
    summarizeLinkedTables(tables, links, "A");
    expect(tables).toEqual(tablesCopy);
    expect(links).toEqual(linksCopy);
  });

  it("table liée source : garde seulement son champ de liaison vers la table choisie", () => {
    expect(fieldNames(byId(summarize(), "B"))).toEqual(["versA"]);
  });

  it("table liée source avec plusieurs champs de liaison : garde ces champs dans l'ordre d'origine", () => {
    const tables = makeTables();
    tables[1].fields = [text("t"), ref("second", "A"), text("x"), ref("premier", "A"), text("y")];
    const result = summarizeLinkedTables(tables, buildConnections(tables), "A");
    expect(fieldNames(byId(result, "B"))).toEqual(["second", "premier"]);
  });

  it("cible d'une liaison simple : aucun champ gardé", () => {
    const t = byId(summarize(), "T");
    expect(t.fields).toEqual([]);
    expect(t.hiddenFieldCount).toBe(2);
  });

  it("cible d'une liaison bidirectionnelle : le champ miroir est gardé", () => {
    expect(fieldNames(byId(summarize(), "M"))).toEqual(["retour"]);
  });

  it("hiddenFieldCount et totalFieldCount sont justes", () => {
    const result = summarize();
    const b = byId(result, "B");
    expect(b.hiddenFieldCount).toBe(3);
    expect(b.totalFieldCount).toBe(4);
    const m = byId(result, "M");
    expect(m.hiddenFieldCount).toBe(2);
    expect(m.totalFieldCount).toBe(3);
    const t = byId(result, "T");
    expect(t.hiddenFieldCount).toBe(2);
    expect(t.totalFieldCount).toBe(2);
  });

  it("une table dont aucun champ n'est retiré est renvoyée inchangée (même objet, sans compteurs)", () => {
    const tables = makeTables();
    const result = summarizeLinkedTables(tables, buildConnections(tables), "A");
    expect(byId(result, "C")).toBe(tables[4]);
    expect(byId(result, "C").hiddenFieldCount).toBeUndefined();
  });

  it("une table résumée est une copie : la table d'origine garde tous ses champs", () => {
    const tables = makeTables();
    const result = summarizeLinkedTables(tables, buildConnections(tables), "A");
    expect(byId(result, "B")).not.toBe(tables[1]);
    expect(tables[1].fields).toHaveLength(4);
  });

  it("sans aucune liaison : seules les tables sans champ à retirer restent identiques, les autres perdent tous leurs champs", () => {
    const tables = makeTables();
    const result = summarizeLinkedTables(tables, [], "A");
    expect(byId(result, "A")).toBe(tables[0]);
    expect(byId(result, "B").fields).toEqual([]);
    expect(byId(result, "B").hiddenFieldCount).toBe(4);
  });

  it("buildConnections sur le résultat : mêmes liaisons avec la table choisie", () => {
    const tables = makeTables();
    const before = buildConnections(tables);
    const after = buildConnections(summarizeLinkedTables(tables, before, "A"));
    const touching = (links) =>
      links
        .filter((c) => c.from === "A" || c.to === "A")
        .map((c) => `${c.key}:${c.from}>${c.to}`)
        .sort();
    expect(touching(after)).toEqual(touching(before));
    expect(touching(after)).toHaveLength(4);
  });

  it("buildConnections sur le résultat : les fieldIndex sont justes dans les tables résumées", () => {
    const after = buildConnections(summarize());
    const get = (key) => after.find((c) => c.key === key);
    // B résumée = [versA], C = [versA], M résumée = [retour].
    expect(get("B.versA").fieldIndex).toBe(0);
    expect(get("C.versA").fieldIndex).toBe(0);
    // Dans A (non résumée), les positions d'origine restent valables.
    expect(get("A.versT").fieldIndex).toBe(1);
    const mirror = get("A.versM");
    expect(mirror.bidirectional).toBe(true);
    expect(mirror.fieldIndex).toBe(2);
    expect(mirror.toFieldIndex).toBe(0);
  });

  describe("avec expandedIds (tables dépliées)", () => {
    function summarizeWith(expanded) {
      const tables = makeTables();
      const links = buildConnections(tables);
      return { tables, links, result: summarizeLinkedTables(tables, links, "A", new Set(expanded)) };
    }

    it("table dépliée : tous ses champs, dans l'ordre d'origine", () => {
      const { result } = summarizeWith(["B"]);
      expect(fieldNames(byId(result, "B"))).toEqual(["titre", "versA", "versC", "remarque"]);
    });

    it("table dépliée : isExpanded vaut true et totalFieldCount est juste", () => {
      const b = byId(summarizeWith(["B"]).result, "B");
      expect(b.isExpanded).toBe(true);
      expect(b.totalFieldCount).toBe(4);
    });

    it("table dépliée : pas de hiddenFieldCount", () => {
      const b = byId(summarizeWith(["B"]).result, "B");
      expect(b).not.toHaveProperty("hiddenFieldCount");
    });

    it("table dépliée : copie, la table d'origine n'est pas modifiée", () => {
      const { tables, result } = summarizeWith(["B"]);
      expect(byId(result, "B")).not.toBe(tables[1]);
      expect(byId(result, "B").fields).not.toBe(tables[1].fields);
      expect(tables[1].isExpanded).toBeUndefined();
      expect(tables[1].fields).toHaveLength(4);
    });

    it("les autres tables restent résumées", () => {
      const { result } = summarizeWith(["B"]);
      const t = byId(result, "T");
      expect(t.fields).toEqual([]);
      expect(t.hiddenFieldCount).toBe(2);
      expect(t.isExpanded).toBeUndefined();
      const m = byId(result, "M");
      expect(fieldNames(m)).toEqual(["retour"]);
      expect(m.hiddenFieldCount).toBe(2);
      expect(m.isExpanded).toBeUndefined();
    });

    it("plusieurs tables dépliées en même temps", () => {
      const { result } = summarizeWith(["B", "M"]);
      expect(byId(result, "B").isExpanded).toBe(true);
      expect(byId(result, "M").isExpanded).toBe(true);
      expect(fieldNames(byId(result, "M"))).toEqual(["label", "retour", "autre"]);
      expect(byId(result, "T").hiddenFieldCount).toBe(2);
    });

    it("table sans champ à cacher : renvoyée inchangée (même objet) même si elle est dans expandedIds", () => {
      const { tables, result } = summarizeWith(["C"]);
      expect(byId(result, "C")).toBe(tables[4]);
      expect(byId(result, "C").isExpanded).toBeUndefined();
    });

    it("la table choisie reste inchangée (même objet) même si elle est dans expandedIds", () => {
      const { tables, result } = summarizeWith(["A"]);
      expect(byId(result, "A")).toBe(tables[0]);
      expect(byId(result, "A").isExpanded).toBeUndefined();
    });

    it("un identifiant inconnu dans expandedIds est sans effet", () => {
      const withUnknown = summarizeWith(["Inconnue"]).result;
      const without = summarizeWith([]).result;
      expect(withUnknown).toEqual(without);
    });

    it("ne modifie pas les tables, les liaisons ni expandedIds reçus", () => {
      const tables = makeTables();
      const links = buildConnections(tables);
      const expanded = new Set(["B"]);
      const tablesCopy = JSON.parse(JSON.stringify(tables));
      const linksCopy = JSON.parse(JSON.stringify(links));
      summarizeLinkedTables(tables, links, "A", expanded);
      expect(tables).toEqual(tablesCopy);
      expect(links).toEqual(linksCopy);
      expect([...expanded]).toEqual(["B"]);
    });

    it("buildConnections sur le résultat : les fieldIndex sont justes dans la table dépliée", () => {
      const after = buildConnections(summarizeWith(["B"]).result);
      const get = (key) => after.find((c) => c.key === key);
      // B dépliée = [titre, versA, versC, remarque].
      expect(get("B.versA").fieldIndex).toBe(1);
      expect(get("B.versC").fieldIndex).toBe(2);
      expect(get("B.versC").to).toBe("C");
      // Les autres tables restent résumées : mêmes positions que sans dépliage.
      expect(get("C.versA").fieldIndex).toBe(0);
      expect(get("A.versM").toFieldIndex).toBe(0);
    });

    it("buildConnections sur le résultat : le champ miroir d'une table dépliée garde sa position d'origine", () => {
      const mirror = buildConnections(summarizeWith(["M"]).result).find((c) => c.key === "A.versM");
      expect(mirror.bidirectional).toBe(true);
      expect(mirror.fieldIndex).toBe(2);
      expect(mirror.toFieldIndex).toBe(1); // M dépliée = [label, retour, autre]
    });

    it("sans expandedIds (omis ou vide) : résultat identique à avant", () => {
      const tables = makeTables();
      const links = buildConnections(tables);
      const omitted = summarizeLinkedTables(tables, links, "A");
      const empty = summarizeLinkedTables(tables, links, "A", new Set());
      expect(empty).toEqual(omitted);
      expect(omitted.some((t) => "isExpanded" in t)).toBe(false);
      expect(fieldNames(byId(omitted, "B"))).toEqual(["versA"]);
      expect(byId(omitted, "B").hiddenFieldCount).toBe(3);
    });
  });
});

describe("applyFocusStyles", () => {
  let canvas;

  beforeEach(() => {
    canvas = makeCanvas(["A", "B", "C"]);
  });

  it("sans focus : aucune carte n'est marquée active ou estompée", () => {
    applyFocusStyles(canvas, connections, null);
    ["A", "B", "C"].forEach((id) => expect(classesOf(canvas, id)).toEqual(["table-card"]));
  });

  it("la table focalisée et ses tables liées sont actives, les autres estompées", () => {
    applyFocusStyles(canvas, connections, "A");
    expect(classesOf(canvas, "A")).toContain("is-active");
    expect(classesOf(canvas, "B")).toContain("is-active");
    expect(classesOf(canvas, "C")).toContain("is-dimmed");
  });

  it("un nouvel appel retire l'état précédent avant d'appliquer le nouveau focus", () => {
    applyFocusStyles(canvas, connections, "A");
    applyFocusStyles(canvas, connections, "C");
    expect(classesOf(canvas, "A")).toContain("is-dimmed");
    expect(classesOf(canvas, "B")).toContain("is-dimmed");
    expect(classesOf(canvas, "C")).toContain("is-active");
  });
});

describe("applyFocusStyles — table choisie (is-chosen)", () => {
  const links = [
    { key: "Adherents.LivresEmpruntes", from: "Adherents", to: "Livres" },
    { key: "Livres.Exemplaires", from: "Livres", to: "Exemplaires" }
  ];
  let canvas;

  const chosenIds = () => [...canvas.querySelectorAll(".is-chosen")].map((card) => card.dataset.id);

  beforeEach(() => {
    canvas = makeCanvas(["Adherents", "Livres", "Exemplaires", "Parametres"]);
  });

  it("is-chosen est sur la seule table choisie, pas sur ses tables liées", () => {
    applyFocusStyles(canvas, links, "Livres");
    expect(chosenIds()).toEqual(["Livres"]);
  });

  it("la table choisie garde aussi is-active", () => {
    applyFocusStyles(canvas, links, "Livres");
    expect(classesOf(canvas, "Livres")).toContain("is-chosen");
    expect(classesOf(canvas, "Livres")).toContain("is-active");
  });

  it("changer de table choisie déplace is-chosen", () => {
    applyFocusStyles(canvas, links, "Livres");
    applyFocusStyles(canvas, links, "Exemplaires");
    expect(chosenIds()).toEqual(["Exemplaires"]);
  });

  it("quitter le focus (null) retire is-chosen partout", () => {
    applyFocusStyles(canvas, links, "Livres");
    expect(chosenIds()).toHaveLength(1);
    applyFocusStyles(canvas, links, null);
    expect(chosenIds()).toEqual([]);
  });
});
