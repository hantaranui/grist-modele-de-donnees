// Données de démonstration (une bibliothèque fictive), affichées quand le
// widget est ouvert hors de Grist. Dans un document Grist, les vraies tables
// et colonnes sont lues par src/data/gristSource.js.
export const TABLES = [
  {
    id: "Adherents",
    group: "Comptes",
    x: 320,
    y: 580,
    description: "Une personne inscrite à la bibliothèque.",
    fields: [
      { name: "Nom", type: "text" },
      { name: "Email", type: "text" },
      { name: "DateInscription", type: "date" },
      {
        name: "Abonnement",
        type: "ref",
        ref: "Abonnements",
        displayColumn: "Statut",
        description: "L'abonnement de l'adhérent, distinct de celui de son école le cas échéant."
      },
      { name: "Ecole", type: "ref", ref: "Ecoles_Partenaires" },
      { name: "LivresEmpruntes", type: "reflist", ref: "Livres" }
    ]
  },
  {
    id: "Abonnements",
    group: "Comptes",
    x: 320,
    y: 320,
    fields: [
      { name: "Statut", type: "choice" },
      { name: "TypeFormule", type: "choice" },
      { name: "DateDebut", type: "date" },
      { name: "DateExpiration", type: "date" },
      { name: "Montant", type: "numeric" },
      { name: "JoursRestants", type: "int", formula: "rec.DateExpiration - TODAY()" }
    ]
  },
  {
    id: "Ecoles_Partenaires",
    group: "Comptes",
    x: 320,
    y: 898,
    fields: [
      { name: "NomEcole", type: "text" },
      { name: "NbClasses", type: "int" },
      { name: "DateDebut", type: "date" },
      { name: "DateExpiration", type: "date", formula: "rec.DateDebut + 365" },
      // Référence cassée : la table visée n'existe plus (colonne oubliée
      // après une suppression). Exemple de démo pour la détection dédiée
      // (brokenRef est calculé automatiquement par markBrokenReferences).
      { name: "AncienneOffre", type: "ref", ref: "Offres_Archivees" }
    ]
  },
  {
    id: "Livres",
    group: "Contenu",
    x: 700,
    y: 580,
    fields: [
      { name: "Titre", type: "text" },
      { name: "ISBN", type: "text" },
      { name: "NbPages", type: "int" },
      { name: "Prix", type: "numeric" },
      { name: "Description", type: "longtext" },
      { name: "Couverture", type: "attachment" },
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
    group: "Contenu",
    x: 1070,
    y: 580,
    fields: [
      { name: "CodeBarres", type: "text" },
      {
        name: "Livre",
        type: "ref",
        ref: "Livres",
        reverseField: { table: "Livres", name: "Exemplaires" }
      },
      { name: "NbEmprunts", type: "int" },
      { name: "NbRetards", type: "int" },
      { name: "Etagere", type: "int" },
      { name: "TauxRetard", type: "numeric", formula: "rec.NbRetards / rec.NbEmprunts" }
    ]
  },
  {
    id: "Rayon_Jeunesse",
    group: "Modules",
    x: 1430,
    y: 320,
    fields: [
      { name: "Titre", type: "text" },
      { name: "Exemplaire", type: "ref", ref: "Exemplaires" },
      { name: "Presentation", type: "longtext" },
      { name: "TrancheAge", type: "choice" },
      { name: "Theme", type: "text" },
      { name: "DureePret", type: "int" }
    ]
  },
  {
    id: "Rayon_Cuisine",
    group: "Modules",
    x: 1430,
    y: 600,
    fields: [
      { name: "Titre", type: "text" },
      { name: "Exemplaire", type: "ref", ref: "Exemplaires" },
      { name: "Presentation", type: "longtext" },
      { name: "Theme", type: "text" },
      { name: "DureePret", type: "int" }
    ]
  },
  {
    id: "Rayon_Histoire",
    group: "Modules",
    x: 1430,
    y: 860,
    fields: [
      { name: "Titre", type: "text" },
      { name: "Exemplaire", type: "ref", ref: "Exemplaires" },
      { name: "Epoque", type: "choice" },
      { name: "Theme", type: "text" }
    ]
  },
  {
    id: "Parametres",
    group: "Système",
    x: 1430,
    y: 1120,
    description: "Réglages globaux de la bibliothèque (une seule ligne en pratique). Table volontairement isolée.",
    fields: [
      { name: "NomBibliotheque", type: "text" },
      { name: "ContactAccueil", type: "text" },
      { name: "OuvertDimanche", type: "bool" }
    ]
  }
];

// Démonstration sur téléphone : table choisie à l'ouverture.
export const DEMO_START_TABLE = "Livres";

export function tableById(tables, id) {
  return tables.find((t) => t.id === id);
}

export function defaultPositions(tables) {
  const positions = {};
  tables.forEach((t) => {
    positions[t.id] = { x: t.x, y: t.y };
  });
  return positions;
}
