// Dit si une colonne n'a jamais été touchée par l'auteur du document.
// Deux cas possibles (ces marques sont posées par gristSource.js) :
// - isGeneric : colonne de données dont le type n'a jamais été choisi ;
// - isEmptyColumn : état "Colonne vide" de Grist, celui des colonnes A, B et
//   C d'un document neuf. Grist les enregistre comme des formules sans texte
//   (type "Any", isFormula vrai, formule vide), donc sans isGeneric.
// Une colonne vide peut quand même avoir reçu un type (une date, par
// exemple) : elle a alors été touchée. D'où la vérification du type "text",
// celui que le widget affiche quand aucun type n'a été choisi.
export function isUntouchedField(field) {
  return Boolean(field.isGeneric || (field.isEmptyColumn && field.type === "text"));
}

// Un document Grist tout juste créé n'est jamais réellement vide : il
// contient toujours une table par défaut, avec 3 colonnes A/B/C à l'état
// "Colonne vide" (voir isUntouchedField). On l'assimile à un document vide
// plutôt que d'afficher ce fantôme comme s'il s'agissait d'un vrai début de
// modèle.
// Chaque colonne doit aussi avoir gardé le nom donné par Grist (une seule
// lettre majuscule, de A à Z). Renommer une colonne, même sans la remplir,
// montre que la personne a commencé son modèle : il ne faut donc plus cacher
// sa table.
export function isEffectivelyEmpty(tables) {
  if (tables.length === 0) return true;
  if (tables.length > 1) return false;

  const [table] = tables;
  return !table.description && table.fields.every((f) => isUntouchedField(f) && /^[A-Z]$/.test(f.name));
}
