import { defaultPositions } from "./data/tables.js";
import { createStagingState } from "./data/staging.js";

export function createState(tables) {
  return {
    focused: null,
    showAll: false,
    search: "",
    hoveredConn: null,
    zoom: 1,
    // Mode édition : désactivé par défaut à chaque ouverture du widget. On
    // est en lecture par défaut, et l'édition demande une activation
    // explicite : aucune interaction de création n'est possible tant que ce
    // n'est pas true.
    editMode: false,
    // Vrai pendant l'écriture dans Grist : un seul envoi à la fois, et le
    // brouillon ne peut plus changer jusqu'à la fin.
    isSubmitting: false,
    // Brouillon de schéma (tables/champs/liaisons pas encore écrits dans
    // Grist) — voir data/staging.js et data/displayModel.js.
    staging: createStagingState(),
    // Mode focus rangé : positions propres au focus (null hors focus).
    // state.positions n'est JAMAIS modifié par le focus : c'est ce qui permet
    // de retrouver les cartes (déplacements à la main compris) à la sortie.
    focusPositions: null,
    // Tables liées résumées pendant ce focus : choisi à l'entrée (vrai/faux),
    // identique jusqu'à la sortie du focus (remis à false hors focus).
    focusSummarized: false,
    // Tables résumées que l'on a dépliées (ensemble d'identifiants de tables).
    // Vidé quand on change de focus ou qu'on le quitte.
    expandedIds: new Set(),
    // Zoom et défilement d'avant le premier focus (null hors focus).
    // Passer d'un focus à un autre ne remplace pas cette mémoire.
    focusMemory: null,
    // Résultats de recherche affichés : null, ou { query, isSummarized, positions }.
    // state.positions n'est JAMAIS modifié par la recherche.
    searchView: null,
    // Zoom et défilement d'avant la recherche (null hors recherche).
    searchMemory: null,
    defaultPositions: defaultPositions(tables),
    positions: defaultPositions(tables)
  };
}

export function resetPositions(state) {
  state.positions = JSON.parse(JSON.stringify(state.defaultPositions));
  return state.positions;
}
