import { describe, it, expect } from "vitest";
import {
  buildConnections,
  connectedTables,
  computeTargetOffset,
  orphanTableIds,
  linkCountsByTable
} from "../src/data/connections.js";
import { HEADER_H, ROW_H } from "../src/constants.js";

const TABLES = [
  {
    id: "Utilisateurs",
    fields: [
      { name: "Nom", type: "text" },
      { name: "Abonnement", type: "ref", ref: "Abonnement" }
    ]
  },
  { id: "Abonnement", fields: [{ name: "Statut", type: "choice" }] },
  {
    id: "Livres",
    fields: [
      { name: "Exemplaires", type: "reflist", ref: "Exemplaires" },
      { name: "Responsable", type: "ref", ref: "Exemplaires" }
    ]
  },
  { id: "Exemplaires", fields: [{ name: "Titre", type: "text" }] }
];

describe("buildConnections", () => {
  it("ne crée une liaison que pour les champs ref/reflist", () => {
    const connections = buildConnections(TABLES);
    expect(connections).toHaveLength(3);
    expect(connections.map((c) => c.key)).toEqual([
      "Utilisateurs.Abonnement",
      "Livres.Exemplaires",
      "Livres.Responsable"
    ]);
  });

  it("conserve la table source, le champ et la table cible", () => {
    const [conn] = buildConnections(TABLES);
    expect(conn).toMatchObject({ from: "Utilisateurs", fieldIndex: 1, to: "Abonnement", kind: "ref" });
  });

  it("étale les liaisons qui pointent vers la même table sur toute sa hauteur", () => {
    const connections = buildConnections(TABLES);
    const towardExemplaire = connections.filter((c) => c.to === "Exemplaires");
    // Exemplaires n'a qu'un champ : cardHeight = HEADER_H + ROW_H = 65.
    expect(towardExemplaire.map((c) => c.targetOffset)).toEqual([-9, 36]);
  });

  it("laisse un décalage nul quand une seule liaison cible la table", () => {
    const connections = buildConnections(TABLES);
    const towardAbonnement = connections.find((c) => c.to === "Abonnement");
    expect(towardAbonnement.targetOffset).toBe(0);
  });
});

describe("computeTargetOffset", () => {
  it("décalage nul pour un groupe d'une seule liaison", () => {
    expect(computeTargetOffset(0, 1, 500)).toBe(0);
  });

  it("place la première et la dernière liaison près des bords de la carte", () => {
    const height = 400;
    const offsets = [0, 1].map((i) => computeTargetOffset(i, 2, height));
    expect(offsets[0]).toBeCloseTo(-9, 5);
    expect(offsets[1]).toBeCloseTo(height - HEADER_H / 2 - 10, 5);
  });

  it("répartit un grand nombre de liaisons sur toute la hauteur d'une carte haute, sans chevauchement", () => {
    // Une table avec beaucoup de champs (donc une carte haute) référencée par
    // des dizaines d'autres tables : cas réel sur un gros document Grist.
    const fieldCount = 48;
    const height = HEADER_H + fieldCount * ROW_H;
    const groupSize = 30;
    const offsets = Array.from({ length: groupSize }, (_, i) => computeTargetOffset(i, groupSize, height));

    // Écart minimal entre deux points consécutifs : largement plus que
    // l'épaisseur d'un trait, donc les liaisons restent distinguables.
    for (let i = 1; i < offsets.length; i++) {
      expect(offsets[i] - offsets[i - 1]).toBeGreaterThan(20);
    }
    // Toujours dans les limites de la carte.
    offsets.forEach((offset) => {
      expect(offset).toBeGreaterThanOrEqual(-HEADER_H / 2);
      expect(offset).toBeLessThanOrEqual(height - HEADER_H / 2);
    });
  });

  it("ne dépasse jamais les bornes même si la carte cible est minuscule", () => {
    const offset = computeTargetOffset(0, 5, 15);
    expect(offset).toBe(0);
  });
});

describe("buildConnections — paires bidirectionnelles (reverseCol)", () => {
  const withMirrorPair = [
    {
      id: "Livres",
      fields: [
        {
          name: "Exemplaires",
          type: "reflist",
          ref: "Exemplaires",
          reverseField: { table: "Exemplaires", name: "Livre" }
        }
      ]
    },
    {
      id: "Exemplaires",
      fields: [
        { name: "Titre", type: "text" },
        {
          name: "Livre",
          type: "ref",
          ref: "Livres",
          reverseField: { table: "Livres", name: "Exemplaires" }
        }
      ]
    }
  ];

  it("fusionne une paire mutuelle en une seule liaison champ-à-champ", () => {
    const connections = buildConnections(withMirrorPair);
    expect(connections).toHaveLength(1);
    expect(connections[0]).toMatchObject({
      from: "Livres",
      fieldIndex: 0,
      to: "Exemplaires",
      toFieldIndex: 1,
      bidirectional: true
    });
  });

  it("ne fusionne pas quand le pointeur miroir n'est pas mutuel", () => {
    const oneSided = [
      {
        id: "Livres",
        fields: [{ name: "Exemplaires", type: "reflist", ref: "Exemplaires" }]
      },
      {
        id: "Exemplaires",
        fields: [
          {
            name: "Livre",
            type: "ref",
            ref: "Livres",
            reverseField: { table: "Livres", name: "Exemplaires" }
          }
        ]
      }
    ];
    const connections = buildConnections(oneSided);
    expect(connections).toHaveLength(2);
    expect(connections.every((c) => !c.bidirectional)).toBe(true);
  });

  it("une liaison fusionnée n'a pas de targetOffset", () => {
    const connections = buildConnections(withMirrorPair);
    expect(connections[0].targetOffset).toBeUndefined();
  });
});

describe("connectedTables", () => {
  it("retourne les tables liées dans les deux sens", () => {
    const connections = buildConnections(TABLES);
    expect(connectedTables(connections, "Exemplaires")).toEqual(new Set(["Livres"]));
    expect(connectedTables(connections, "Livres")).toEqual(new Set(["Exemplaires"]));
  });

  it("retourne un set vide pour une table sans liaison", () => {
    const connections = buildConnections(TABLES);
    expect(connectedTables(connections, "Inconnue").size).toBe(0);
  });
});

describe("buildConnections — références cassées", () => {
  it("ne crée pas de liaison pour un champ marqué brokenRef", () => {
    const tables = [
      { id: "A", fields: [{ name: "X", type: "ref", ref: "Inexistante", brokenRef: true }] }
    ];
    const connections = buildConnections(tables);
    expect(connections).toHaveLength(0);
  });
});

describe("orphanTableIds", () => {
  it("ne retient que les tables sans aucune liaison entrante ni sortante", () => {
    const tables = [...TABLES, { id: "Isolee", fields: [{ name: "Note", type: "text" }] }];
    const connections = buildConnections(tables);
    expect(orphanTableIds(tables, connections)).toEqual(new Set(["Isolee"]));
  });

  it("renvoie un set vide quand toutes les tables sont liées", () => {
    const connections = buildConnections(TABLES);
    expect(orphanTableIds(TABLES, connections).size).toBe(0);
  });

  it("une table cible d'une référence n'est pas orpheline", () => {
    const tables = [
      { id: "A", fields: [{ name: "Ref", type: "ref", ref: "B" }] },
      { id: "B", fields: [{ name: "Nom", type: "text" }] }
    ];
    const connections = buildConnections(tables);
    expect(orphanTableIds(tables, connections)).toEqual(new Set());
  });
});

describe("linkCountsByTable", () => {
  const makeTables = (...ids) => ids.map((id) => ({ id, fields: [] }));

  it("une table sans liaison vaut 0 et figure bien dans la Map", () => {
    const counts = linkCountsByTable(makeTables("Parametres"), []);
    expect(counts.has("Parametres")).toBe(true);
    expect(counts.get("Parametres")).toBe(0);
  });

  it("une liaison compte pour 1 au départ et pour 1 à l'arrivée", () => {
    const links = [{ key: "Adherents.Ecole", from: "Adherents", to: "Ecoles_Partenaires" }];
    const counts = linkCountsByTable(makeTables("Adherents", "Ecoles_Partenaires"), links);
    expect(counts.get("Adherents")).toBe(1);
    expect(counts.get("Ecoles_Partenaires")).toBe(1);
  });

  it("deux colonnes différentes qui visent la même table comptent pour 2", () => {
    const tables = [
      {
        id: "Adherents",
        fields: [
          { name: "LivresEmpruntes", type: "reflist", ref: "Livres" },
          { name: "LivrePrefere", type: "ref", ref: "Livres" }
        ]
      },
      { id: "Livres", fields: [{ name: "Titre", type: "text" }] }
    ];
    const counts = linkCountsByTable(tables, buildConnections(tables));
    expect(counts.get("Adherents")).toBe(2);
    expect(counts.get("Livres")).toBe(2);
  });

  it("une table reliée à elle-même compte pour 1, pas 2", () => {
    const links = [{ key: "Livres.TomeSuivant", from: "Livres", to: "Livres" }];
    expect(linkCountsByTable(makeTables("Livres"), links).get("Livres")).toBe(1);
  });

  it("une paire de références miroir compte pour 1 dans chaque table", () => {
    const tables = [
      {
        id: "Livres",
        fields: [
          {
            name: "Exemplaires",
            type: "reflist",
            ref: "Exemplaires",
            reverseField: { table: "Exemplaires", name: "Livre" }
          }
        ]
      },
      {
        id: "Exemplaires",
        fields: [
          { name: "Livre", type: "ref", ref: "Livres", reverseField: { table: "Livres", name: "Exemplaires" } }
        ]
      }
    ];
    const counts = linkCountsByTable(tables, buildConnections(tables));
    expect(counts.get("Livres")).toBe(1);
    expect(counts.get("Exemplaires")).toBe(1);
  });

  it("une référence cassée ne compte pas", () => {
    const tables = [
      {
        id: "Ecoles_Partenaires",
        fields: [{ name: "AncienneOffre", type: "ref", ref: "Offres_Archivees", brokenRef: true }]
      }
    ];
    const counts = linkCountsByTable(tables, buildConnections(tables));
    expect(counts).toEqual(new Map([["Ecoles_Partenaires", 0]]));
  });

  it("une liaison vers une table absente de la liste ne crée pas d'entrée et ne provoque pas d'erreur", () => {
    const links = [{ key: "Adherents.Ecole", from: "Adherents", to: "Ecoles_Partenaires" }];
    const counts = linkCountsByTable(makeTables("Adherents"), links);
    expect(counts.has("Ecoles_Partenaires")).toBe(false);
    expect(counts).toEqual(new Map([["Adherents", 1]]));
  });

  it("les deux listes reçues ne sont pas modifiées", () => {
    const tables = makeTables("Adherents", "Livres");
    const links = [{ key: "Adherents.LivresEmpruntes", from: "Adherents", to: "Livres" }];
    const tablesCopy = structuredClone(tables);
    const linksCopy = structuredClone(links);
    linkCountsByTable(tables, links);
    expect(tables).toEqual(tablesCopy);
    expect(links).toEqual(linksCopy);
  });

  it("une liste de tables vide renvoie une Map vide", () => {
    const links = [{ key: "Adherents.LivresEmpruntes", from: "Adherents", to: "Livres" }];
    expect(linkCountsByTable([], links)).toEqual(new Map());
  });
});