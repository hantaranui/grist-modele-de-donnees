import { buildConnections } from "../data/connections.js";
import { CARD_W } from "../constants.js";
import { cardHeight, searchLayout } from "../layout.js";
import { stackLayout } from "../phoneLayout.js";
import { matchingTableIds, summarizeMatches } from "../search.js";
import { needsFocusSummary, tablesBounds } from "../zoom.js";

// Attente (ms) après la dernière lettre tapée avant d'afficher les résultats.
const SEARCH_DELAY = 250;

// Recherche : rassemble les tables trouvées à l'écran, puis rend la vue d'avant.
export function setupSearchResults(app) {
  const { dom, state } = app;

  let searchTimer = null;

  // Tables trouvées et liaisons entre elles. En résumé, les numéros de champs
  // changent : les liaisons sont donc recalculées.
  function searchResultView(display) {
    const { query, isSummarized, positions } = state.searchView;
    const ids = matchingTableIds(display.displayTables, query);
    const source = isSummarized ? summarizeMatches(display.displayTables, query) : display.displayTables;
    const all = isSummarized ? buildConnections(source) : display.displayConnections;
    return {
      tables: source.filter((t) => ids.has(t.id)),
      connections: all.filter((c) => ids.has(c.from) && ids.has(c.to)),
      positions
    };
  }

  // Range les tables trouvées (null si aucune). Si les tables complètes seraient
  // illisibles à l'écran, elles sont résumées à leurs champs trouvés.
  function computeSearchView(display, query) {
    const ids = matchingTableIds(display.displayTables, query);
    if (ids.size === 0) return null;
    const pick = (list) => list.filter((t) => ids.has(t.id));
    // Téléphone : toujours résumées et empilées.
    if (app.isPhone()) {
      const found = pick(summarizeMatches(display.displayTables, query));
      return { query, isSummarized: true, positions: stackLayout(found, app.viewportSize().width) };
    }
    const full = pick(display.displayTables);
    const fullPositions = searchLayout(full);
    const fits = !needsFocusSummary(tablesBounds(full, fullPositions, CARD_W, cardHeight), app.viewportSize());
    if (fits) return { query, isSummarized: false, positions: fullPositions };
    return { query, isSummarized: true, positions: searchLayout(pick(summarizeMatches(display.displayTables, query))) };
  }

  // Affiche et cadre les résultats (jamais en mode édition ni en focus).
  function showSearchResults() {
    const isPhone = app.isPhone();
    // Sur téléphone, la table choisie reste affichée jusqu'aux résultats.
    if (state.editMode || (state.focusPositions && !isPhone) || state.search.trim() === "") return;
    const searchView = computeSearchView(app.getDisplay(), state.search);
    // Aucun résultat : toutes les tables, estompées, avec la vue d'avant.
    // Sur téléphone : la vue d'avant, et une phrase sous le champ.
    if (!searchView) {
      if (isPhone) app.showViewBeforeSearch({ noResult: true });
      else closeSearchResults();
      return;
    }
    if (isPhone) app.prepareSearchResults();
    // Vue d'avant : mémorisée une seule fois, au premier affichage des résultats.
    if (!state.searchView) state.searchMemory = app.rememberView();
    state.searchView = searchView;
    app.renderAll();
    if (isPhone) app.frameStack();
    else app.fitToView();
  }

  // Ferme les résultats et rend le zoom et le défilement d'avant la recherche.
  function closeSearchResults() {
    clearTimeout(searchTimer);
    if (!state.searchView) return;
    const memory = state.searchMemory;
    state.searchView = null;
    state.searchMemory = null;
    // En focus : cette vue sera rendue à la sortie du focus.
    if (state.focusPositions) { state.focusMemory = memory; return; }
    app.renderAll();
    app.restoreView(memory);
  }

  // Vide le champ de recherche et ferme les résultats.
  function clearSearch() {
    dom.search.value = "";
    state.search = "";
    closeSearchResults();
    app.applySearch(app.getDisplay().displayTables);
  }

  dom.search.addEventListener("input", (e) => {
    state.search = e.target.value;
    clearTimeout(searchTimer);
    const isEmpty = state.search.trim() === "";
    if (app.isPhone()) {
      if (isEmpty) app.showViewBeforeSearch();
      else searchTimer = setTimeout(showSearchResults, SEARCH_DELAY);
      return;
    }
    if (!isEmpty && state.focusPositions) app.leaveFocus(); // chercher quitte le focus
    // Estompage immédiat ; les résultats s'affichent après une courte pause.
    app.applySearch(app.getDisplay().displayTables);
    if (isEmpty) closeSearchResults();
    else searchTimer = setTimeout(showSearchResults, SEARCH_DELAY);
  });

  Object.assign(app, { searchResultView, computeSearchView, showSearchResults, closeSearchResults, clearSearch });
}
