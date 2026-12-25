export const TYPE_LABELS = {
  text: "Texte",
  longtext: "Texte", // Grist ne distingue pas texte et texte long
  numeric: "Numérique",
  int: "Entier",
  bool: "Booléen",
  date: "Date",
  datetime: "Date et heure",
  choice: "Choix unique",
  choicelist: "Choix multiple",
  attachment: "Pièce jointe",
  ref: "Référence",
  reflist: "Référence multiple"
};

// Couleur de l'étoile de chaque groupe de tables. Ce sont des variables CSS
// définies dans src/style.css : le navigateur choisit seul la valeur claire ou
// sombre.
export const GROUP_COLORS = {
  Comptes: "var(--group-comptes)",
  Contenu: "var(--group-contenu)",
  Modules: "var(--group-modules)",
  Système: "var(--group-systeme)"
};

// Diamètre de l'étoile (en pixels) selon le nombre de liaisons de la table :
// 0, 1, 2, 3, puis « 4 et plus » pour la dernière valeur.
export const STAR_SIZES = [5, 7, 9, 11, 13];

// Types proposés à la création d'un champ (mode édition) :
// exclut délibérément ref/reflist (créés en traçant une liaison sur le
// canvas) et longtext (pas un vrai type Grist distinct).
export const CREATABLE_FIELD_TYPES = [
  "text",
  "numeric",
  "int",
  "bool",
  "date",
  "datetime",
  "choice",
  "choicelist",
  "attachment"
];

// Types pour lesquels la création propose de renseigner la liste des
// valeurs autorisées (widgetOptions.choices côté Grist).
export const CHOICE_LIKE_TYPES = ["choice", "choicelist"];

export const CARD_W = 232;
export const HEADER_H = 38;
export const ROW_H = 27;
