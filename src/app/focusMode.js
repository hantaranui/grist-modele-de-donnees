import { buildConnections } from "../data/connections.js";
import { tableById } from "../data/tables.js";
import { CARD_W } from "../constants.js";
import { focusLinkedTablesOrdered, focusTableIds, summarizeLinkedTables } from "../focus.js";
import { cardHeight, focusLayout, shiftTablesBelow } from "../layout.js";
import { stackLayout, stackOrder } from "../phoneLayout.js";
import { FOCUS_MIN_ZOOM, computeFitZoom, computeFocusZoom, needsFocusSummary, tablesBounds } from "../zoom.js";

// Marge au-dessus de la table choisie quand tout ne tient pas à l'écran
// (moitié du « padding » de computeFitZoom, qui vaut 60).
const FOCUS_TOP_PADDING = 30;

// Mode focus : la table choisie et ses tables liées, rangées à part.
// state.positions n'est jamais modifié ici.
export function setupFocusMode(app) {
  const { dom, state } = app;

  // Tables et liaisons sur lesquelles le focus travaille. Si le résumé est
  // actif (state.focusSummarized), les tables liées sont réduites à leurs champs
  // de liaison avec la table choisie, et les liaisons sont recalculées sur ce
  // résultat (les numéros de champs ont changé). Sinon : tout tel quel.
  function focusSource(display) {
    if (!state.focusSummarized || !state.focused) return display;
    const displayTables = summarizeLinkedTables(
      display.displayTables,
      display.displayConnections,
      state.focused,
      state.expandedIds
    );
    return { ...display, displayTables, displayConnections: buildConnections(displayTables) };
  }

  // La table choisie, ses tables liées et les liaisons entre elles.
  function focusView(display) {
    // En focus : tables et liaisons résumées si le résumé a été choisi à l'entrée.
    const { displayTables, displayConnections } = focusSource(display);
    const ids = focusTableIds(displayConnections, state.focused);
    const tables = displayTables.filter((t) => ids.has(t.id));
    const shown = new Set(tables.map((t) => t.id));
    const connections = displayConnections.filter((c) => shown.has(c.from) && shown.has(c.to));
    return { tables, connections, positions: state.focusPositions };
  }

  // Calcule le rangement du focus dans state.focusPositions (jamais dans state.positions).
  function computeFocusPositions(rawDisplay) {
    const display = focusSource(rawDisplay); // résumé inclus s'il est actif
    const focusedTable = tableById(display.displayTables, state.focused);
    const linked = focusLinkedTablesOrdered(display.displayTables, display.displayConnections, state.focused);
    if (!app.isPhone()) {
      state.focusPositions = focusLayout(focusedTable, linked);
      return;
    }
    const ordered = stackOrder(linked, display.displayConnections, state.focused);
    state.focusPositions = stackLayout([focusedTable, ...ordered], app.viewportSize().width);
  }

  // Le PDF garde toujours le rangement en colonnes, même depuis un téléphone.
  function focusPdfPositions(view) {
    if (!app.isPhone()) return view.positions;
    const linked = focusLinkedTablesOrdered(view.tables, view.connections, state.focused);
    return focusLayout(tableById(view.tables, state.focused), linked);
  }

  // Zoom du focus puis centrage. Tout tient au plancher de zoom : on centre
  // l'ensemble. Sinon : la table choisie, centrée en largeur, en-tête visible en haut.
  function frameFocusView(view) {
    if (app.isPhone()) {
      app.frameStack();
      return;
    }
    const bounds = tablesBounds(view.tables, view.positions, CARD_W, cardHeight);
    const viewport = app.viewportSize();
    app.setExactZoom(computeFocusZoom(bounds, viewport));
    if (computeFitZoom(bounds, viewport) >= FOCUS_MIN_ZOOM) {
      app.centerOn(bounds);
      return;
    }
    const pos = view.positions[state.focused];
    dom.canvasWrap.scrollLeft = (pos.x + CARD_W / 2) * state.zoom - viewport.width / 2;
    dom.canvasWrap.scrollTop = pos.y * state.zoom - FOCUS_TOP_PADDING;
  }

  // Téléphone tourné : même table, mêmes tables dépliées, nouvelle largeur.
  function restackFocus() {
    const display = app.getDisplay();
    computeFocusPositions(display);
    app.renderAll();
    app.frameStack();
  }

  // Marque une table comme choisie : badge de focus et retour en « Mode focus ».
  function selectTable(id) {
    state.focused = id;
    app.setShowAll(false);
    dom.focusBanner.classList.add("is-visible");
    dom.focusName.textContent = id;
  }

  // Efface tout ce qui appartient au focus rangé (sans afficher) et renvoie la
  // mémoire du zoom et du défilement d'avant le focus (ou null).
  function clearFocusState() {
    const memory = state.focusMemory;
    state.focused = null;
    state.focusPositions = null;
    state.focusSummarized = false;
    state.expandedIds.clear();
    state.focusMemory = null;
    dom.focusBanner.classList.remove("is-visible");
    return memory;
  }

  // Entre dans le focus rangé (hors mode édition), ou passe d'un focus à un autre.
  function enterFocus(id) {
    const display = app.getDisplay();
    if (!tableById(display.displayTables, id)) return;
    if (state.focused === id && state.focusPositions) return; // déjà en focus sur cette table
    // Mémoire du zoom et du défilement : seulement au premier focus.
    if (!state.focusMemory) state.focusMemory = app.rememberView();
    selectTable(id);
    app.noteFocus(id);
    state.expandedIds.clear(); // un autre focus : plus aucune table dépliée
    // 1) Rangement complet (sans résumé) pour mesurer ce qu'il faudrait afficher.
    //    Sur téléphone, les tables liées sont toujours résumées.
    state.focusSummarized = app.isPhone();
    computeFocusPositions(display);
    // 2) Si cela serait illisible (zoom d'ajustement sous le plancher), on résume
    //    les tables liées et on range de nouveau. Le choix reste le même jusqu'à
    //    la sortie de ce focus. Sans taille d'écran connue (0), on ne résume pas.
    const viewport = app.viewportSize();
    if (!app.isPhone() && viewport.width > 0 && viewport.height > 0) {
      const bounds = tablesBounds(app.currentView(display).tables, state.focusPositions, CARD_W, cardHeight);
      if (needsFocusSummary(bounds, viewport)) {
        state.focusSummarized = true;
        computeFocusPositions(display);
      }
    }
    app.renderAll();
    frameFocusView(app.currentView(display));
  }

  // Quitte le focus : retour aux résultats de recherche s'il y en a, sinon aux
  // positions de state.positions ; puis le zoom et le défilement d'avant reviennent.
  function leaveFocus() {
    if (!state.focusPositions) {
      // Pas de rangement (hors focus ou mode édition) : seulement la sélection.
      state.focused = null;
      dom.focusBanner.classList.remove("is-visible");
      app.refreshFocusStyles();
      return;
    }
    const memory = clearFocusState();
    app.renderAll();
    if (memory) app.restoreView(memory);
  }

  // Quitte le focus. Après un clic très rapide pendant une recherche, les
  // résultats n'étaient pas encore rassemblés : on le fait maintenant.
  function leaveFocusToResults() {
    leaveFocus();
    if (!state.searchView) app.showSearchResults();
  }

  function setFocus(id) {
    if (!id) {
      // Téléphone : toucher à côté, ou la table déjà choisie, ne ferme pas la
      // pile (tout le schéma serait illisible). Voir « Tout voir » dans phone.js.
      if (!(app.isPhone() && state.focusPositions)) leaveFocusToResults();
    } else if (state.editMode) {
      // Mode édition : ancien comportement (cartes grisées, rien ne bouge).
      selectTable(id);
      app.refreshFocusStyles();
    } else {
      enterFocus(id);
    }
  }

  // Choisir la table déjà choisie la désélectionne.
  function toggleFocus(id) {
    setFocus(state.focused === id ? null : id);
  }

  // Déplie (expand = true) ou réduit (expand = false) une table résumée, sans
  // changer le focus, le zoom ni le défilement.
  // 1) On mesure la hauteur de la carte avant, 2) on change la liste, 3) on
  // mesure après et on pousse vers le bas les cartes situées sous elle
  // (shiftTablesBelow : une carte déplacée à la main garde sa place, au
  // décalage près), 4) on réaffiche (liaisons et taille du canvas inclus),
  // 5) le focus clavier est rendu au bouton de l'action inverse.
  function setExpanded(tableId, expand) {
    if (!state.focusPositions || state.expandedIds.has(tableId) === expand) return;
    const heightOf = () => {
      const t = tableById(focusSource(app.getDisplay()).displayTables, tableId);
      return t ? cardHeight(t) : 0;
    };
    const before = heightOf();
    if (expand) state.expandedIds.add(tableId);
    else state.expandedIds.delete(tableId);
    const delta = heightOf() - before;
    if (delta !== 0) state.focusPositions = shiftTablesBelow(state.focusPositions, tableId, delta);

    // Le défilement est mémorisé : réafficher les cartes ne doit pas faire bouger la vue.
    const { scrollLeft, scrollTop } = dom.canvasWrap;
    app.renderAll();
    dom.canvasWrap.scrollLeft = scrollLeft;
    dom.canvasWrap.scrollTop = scrollTop;

    // Bouton inverse : « Réduire » après un dépliage, la ligne « + n » après une réduction.
    const selector = expand ? ".collapse-btn" : ".summary-row";
    const button = dom.canvasContent.querySelector(`.table-card[data-id="${CSS.escape(tableId)}"] ${selector}`);
    if (button) button.focus({ preventScroll: true });
  }

  // Défilement animé ("smooth"), ou immédiat ("auto") si la personne a demandé
  // moins d'animations dans son ordinateur. Relu à chaque défilement : le
  // réglage peut changer pendant que le widget est ouvert.
  function scrollBehavior() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  }

  function scrollToCard(tableId) {
    const card = dom.canvasContent.querySelector(`.table-card[data-id="${CSS.escape(tableId)}"]`);
    if (card) card.scrollIntoView({ behavior: scrollBehavior(), block: "center", inline: "center" });
  }

  function jumpTo(tableId) {
    setFocus(tableId);
    // En focus, la vue vient d'être placée sur l'ensemble : on ne la recentre pas.
    if (!state.focusPositions) scrollToCard(tableId);
  }

  // Vrai si la ligne de champ est entièrement visible dans la zone du schéma.
  function isRowVisible(row) {
    const rowRect = row.getBoundingClientRect();
    const wrapRect = dom.canvasWrap.getBoundingClientRect();
    return (
      rowRect.top >= wrapRect.top &&
      rowRect.bottom <= wrapRect.top + dom.canvasWrap.clientHeight &&
      rowRect.left >= wrapRect.left &&
      rowRect.right <= wrapRect.left + dom.canvasWrap.clientWidth
    );
  }

  // Cible une ligne de champ précise (ex. depuis le tableau de bord santé) :
  // sur une carte à beaucoup de champs, sauter juste à la table ne suffit
  // pas à repérer laquelle est en cause, surtout si son nom est tronqué dans
  // le panneau — on scrolle jusqu'à la ligne et on la fait flasher.
  function jumpToField(tableId, fieldName) {
    setFocus(tableId);
    const row = dom.canvasContent.querySelector(
      `.table-card[data-id="${CSS.escape(tableId)}"] .field-row[data-field="${CSS.escape(fieldName)}"]`
    );
    if (!row) {
      if (!state.focusPositions) scrollToCard(tableId);
      return;
    }
    // En focus, on ne recentre la vue que si la ligne n'est pas déjà visible.
    if (!(state.focusPositions && isRowVisible(row))) {
      row.scrollIntoView({ behavior: scrollBehavior(), block: "center", inline: "center" });
    }
    row.classList.remove("is-jump-target");
    void row.offsetWidth; // relance l'animation même si la même ligne est reciblée coup sur coup
    row.classList.add("is-jump-target");
    row.addEventListener("animationend", () => row.classList.remove("is-jump-target"), { once: true });
  }

  dom.focusClear.addEventListener("click", () => setFocus(null));

  Object.assign(app, {
    focusView,
    computeFocusPositions,
    focusPdfPositions,
    restackFocus,
    clearFocusState,
    leaveFocus,
    leaveFocusToResults,
    setFocus,
    toggleFocus,
    setExpanded,
    jumpTo,
    jumpToField
  });
}
