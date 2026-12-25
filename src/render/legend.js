import { icon } from "../icons.js";

const LEGEND_TYPES = [
  ["text", "Texte"],
  ["numeric", "Numérique"],
  ["int", "Entier"],
  ["bool", "Booléen"],
  ["date", "Date"],
  ["datetime", "Date et heure"],
  ["choice", "Choix unique"],
  ["choicelist", "Choix multiple"],
  ["attachment", "Pièce jointe"]
];

export function renderLegend(legendBody) {
  legendBody.innerHTML = "";
  LEGEND_TYPES.forEach(([type, label]) => {
    legendBody.insertAdjacentHTML("beforeend", `<div class="legend-item">${icon(type)}<span>${label}</span></div>`);
  });
  legendBody.insertAdjacentHTML(
    "beforeend",
    `<div class="legend-item ref">${icon("ref")}<span>Référence</span></div>`
  );
  legendBody.insertAdjacentHTML(
    "beforeend",
    `<div class="legend-item ref">${icon("reflist")}<span>Référence multiple</span></div>`
  );
  legendBody.insertAdjacentHTML(
    "beforeend",
    `<div class="legend-item"><span class="ftag" style="position:static">ƒx</span><span>Formule</span></div>`
  );
  // Dernière ligne, sur toute la largeur : une petite et une grande étoile.
  // Elles sont décoratives (aria-hidden), le texte dit la même chose.
  legendBody.insertAdjacentHTML(
    "beforeend",
    `<div class="legend-item legend-star">
      <span class="star-sample" aria-hidden="true"><i></i><i></i></span>
      <span>Plus l'étoile est grande, plus la table a de liaisons</span>
    </div>`
  );
}
