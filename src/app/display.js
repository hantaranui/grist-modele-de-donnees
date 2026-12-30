import { buildConnections, linkCountsByTable, orphanTableIds } from "../data/connections.js";
import { buildDisplayTables } from "../data/displayModel.js";
import { markBrokenReferences } from "../data/referenceIntegrity.js";
import { tableById } from "../data/tables.js";
import { attachCardBehaviors, renderCards } from "../render/cards.js";
import { applySidebarSearch, renderSidebar } from "../render/sidebar.js";
import { renderWires, updateWireVisibility } from "../render/wires.js";
import { applyFocusStyles } from "../focus.js";
import { focusWireRoutes } from "../geometry.js";
import { stackWireRoutes } from "../phoneLayout.js";
import { applySearchToCards } from "../search.js";

// Affichage du schéma : décide quoi montrer, puis dessine les cartes, les
// liaisons et la barre latérale.
export function setupDisplay(app) {
  const { dom, state, tables, tooltip } = app;

  // Fusionne les tables réelles avec le brouillon de schéma en cours pour le
  // rendu (cartes, liaisons, sidebar, recherche...) — voir data/displayModel.js.
  // Recalculé à chaque usage plutôt que mis en cache : le volume de données
  // en jeu reste modeste, et ça évite tout risque de vue périmée.
  function getDisplay() {
    const displayTables = markBrokenReferences(buildDisplayTables(tables, state.staging));
    const displayConnections = buildConnections(displayTables);
    const displayOrphanIds = orphanTableIds(displayTables, displayConnections);
    return { displayTables, displayConnections, displayOrphanIds };
  }

  // Ce qu'il faut afficher à cet instant :
  // - en focus : la table choisie et ses tables liées, avec state.focusPositions ;
  // - résultats de recherche : les tables trouvées, avec state.searchView.positions ;
  // - sinon : tout, avec state.positions.
  // Seules les liaisons dont les deux tables sont affichées sont gardées.
  function currentView(display) {
    if (state.focusPositions) return app.focusView(display);
    if (state.searchView) return app.searchResultView(display);
    return { tables: display.displayTables, connections: display.displayConnections, positions: state.positions };
  }

  // Positions réellement affichées : focus, sinon résultats de recherche, sinon
  // positions normales (déplacement des cartes et taille du canvas).
  function currentPositions() {
    return state.focusPositions || (state.searchView && state.searchView.positions) || state.positions;
  }

  // Dessine les liaisons de la vue courante (avec côtés et voies en focus).
  function drawWires(view) {
    const computeRoutes = app.isPhone() ? stackWireRoutes : focusWireRoutes;
    const routes = state.focusPositions ? computeRoutes(view.connections, view.positions, state.focused) : null;
    renderWires(dom.wires, view.connections, view.positions, routes);
    updateWireVisibility(dom.wires, view.connections, state);
    applyFocusStyles(dom.canvasContent, view.connections, state.focused);
  }

  // Montre ou masque les liaisons selon le mode choisi, sans les redessiner.
  function refreshWires() {
    updateWireVisibility(dom.wires, currentView(getDisplay()).connections, state);
  }

  // Applique la recherche : barre latérale toujours ; cartes seulement hors focus
  // (en focus, la recherche ne modifie pas les cartes affichées).
  // afterRender : après un nouvel affichage les cartes sont neuves ; sans texte
  // cherché il n'y a rien à appliquer (et on évite de toucher à une carte de
  // brouillon en cours de saisie, qui n'a pas de table associée).
  function applySearch(displayTables, afterRender = false) {
    const nothingToApply = afterRender && state.search.trim() === "";
    if (!state.focusPositions && !nothingToApply) {
      applySearchToCards(dom.canvasContent, displayTables, state.search);
    }
    applySidebarSearch(dom.sidebar, displayTables, state.search);
  }

  // « Mode focus » et « Toutes les liaisons » : un seul des deux à la fois.
  // Met à jour l'état et les deux boutons, sans redessiner.
  function setShowAll(showAll) {
    state.showAll = showAll;
    dom.modeAllBtn.classList.toggle("active", showAll);
    dom.modeFocusBtn.classList.toggle("active", !showAll);
    dom.phoneAllBtn.setAttribute("aria-pressed", String(showAll));
    // Annonce aux lecteurs d'écran lequel des deux modes est actif.
    dom.modeAllBtn.setAttribute("aria-pressed", String(showAll));
    dom.modeFocusBtn.setAttribute("aria-pressed", String(!showAll));
  }

  function renderSidebarRows({ displayTables, displayOrphanIds }) {
    renderSidebar(dom.sidebar, displayTables, state.focused, app.toggleFocus, displayOrphanIds);
  }

  // Remet les cartes (grisées ou non), les liaisons et la barre latérale
  // d'accord avec state.focused, sans toucher aux positions ni à la vue.
  function refreshFocusStyles() {
    const display = getDisplay();
    applyFocusStyles(dom.canvasContent, display.displayConnections, state.focused);
    updateWireVisibility(dom.wires, display.displayConnections, state);
    app.updateDownloadButton();
    renderSidebarRows(display);
    applySidebarSearch(dom.sidebar, display.displayTables, state.search);
  }

  // Avant de dessiner : remet l'état d'accord avec les tables qui existent
  // vraiment (document relu, brouillon supprimé). Renvoie la vue à rendre, ou null.
  function settleState(display) {
    const { displayTables } = display;
    let memoryToRestore = null;
    // En focus : si la table choisie a disparu, on quitte le focus ; si une
    // table affichée n'a pas encore de place dans le focus, on range de nouveau.
    if (state.focusPositions) {
      if (!tableById(displayTables, state.focused)) {
        memoryToRestore = app.clearFocusState();
      } else if (currentView(display).tables.some((t) => !state.focusPositions[t.id])) {
        app.computeFocusPositions(display);
      }
    } else if (state.focused && !tableById(displayTables, state.focused)) {
      // Mode édition : la table choisie a été supprimée, on retire aussi le badge.
      state.focused = null;
      dom.focusBanner.classList.remove("is-visible");
    }
    if (state.focusPositions || !state.searchView) return memoryToRestore;

    const { tables: foundTables } = app.searchResultView(display);
    if (foundTables.length === 0) {
      // Plus aucun résultat (document relu) : toutes les tables reviennent, avec la vue d'avant.
      memoryToRestore = state.searchMemory;
      state.searchView = null;
      state.searchMemory = null;
    } else if (foundTables.some((t) => !state.searchView.positions[t.id])) {
      // Une table trouvée n'a pas encore de place : on range de nouveau.
      state.searchView = app.computeSearchView(display, state.searchView.query);
    }
    return memoryToRestore;
  }

  // Ce que déclenche chaque geste sur une carte (voir render/cards.js).
  function cardCallbacks(view, displayTables) {
    const setHoveredConn = (conn) => {
      state.hoveredConn = conn;
      updateWireVisibility(dom.wires, view.connections, state);
    };
    return {
      onAddField: app.startFieldDraft,
      onRemoveStagedTable: app.removeStagedTableAndRerender,
      onRemoveStagedField: app.removeStagedFieldAndRerender,
      onLinkDragStart: app.startLinkDrag,
      onCardMoved: () => {
        app.updateCanvasSize(view.tables);
        drawWires({ ...view, positions: currentPositions() });
      },
      onCardToggled: app.toggleFocus,
      // « + n autres champs » déplie la table, « Réduire » la replie :
      // dans les deux cas le focus ne change pas. Dans les résultats de
      // recherche (hors focus), « + n autres champs » ouvre le focus de la table.
      onSummaryExpand: (id) => (state.focusPositions ? app.setExpanded(id, true) : app.setFocus(id)),
      onSummaryCollapse: (id) => app.setExpanded(id, false),
      // Sur téléphone, pas d'infobulle sur ce qui se touche (titres, références) :
      // elle peut obliger à toucher deux fois.
      onFieldHover: (row) => {
        if (app.isPhone() && row.classList.contains("is-ref")) return;
        const table = tableById(displayTables, row.dataset.table);
        const field = table.fields.find((f) => f.name === row.dataset.field);
        tooltip.show(field, table.id);
      },
      onFieldMove: (event) => tooltip.move(event),
      onFieldLeave: () => tooltip.hide(),
      onRefEnter: (row) => setHoveredConn(`${row.dataset.table}.${row.dataset.field}`),
      onRefLeave: () => setHoveredConn(null),
      onRefJump: app.jumpTo,
      onTableHover: (tableId) => {
        if (!app.isPhone()) tooltip.showTable(tableById(displayTables, tableId));
      },
      onTableMove: (event) => tooltip.move(event),
      onTableLeave: () => tooltip.hide()
    };
  }

  function renderAll() {
    // Les cartes vont être recréées : plus d'infobulle, de liaison survolée ni de
    // formulaire ouvert (il disparaît avec elles).
    app.cancelActiveDraft();
    tooltip.hide();
    state.hoveredConn = null;
    const display = getDisplay();
    const { displayTables, displayConnections, displayOrphanIds } = display;
    // Taille des étoiles : on compte TOUTES les liaisons, pas seulement celles de
    // la vue en focus. Sinon l'étoile changerait de taille en entrant dans le focus.
    const linkCounts = linkCountsByTable(displayTables, displayConnections);

    const memoryToRestore = settleState(display);
    const view = currentView(display);
    app.updateCanvasSize(view.tables);
    renderSidebarRows(display);
    renderCards(dom.canvasContent, view.tables, view.positions, displayOrphanIds, state.editMode, linkCounts);
    attachCardBehaviors(dom.canvasContent, currentPositions, cardCallbacks(view, displayTables), () => state.zoom);
    drawWires(view);
    app.updateDownloadButton();
    app.updateStagingToolbar();
    app.updateEmptyStateOverlay();
    // Le texte cherché reste appliqué après chaque nouvel affichage.
    applySearch(displayTables, true);
    if (memoryToRestore) app.restoreView(memoryToRestore);
  }

  Object.assign(app, {
    getDisplay,
    currentView,
    currentPositions,
    drawWires,
    refreshWires,
    applySearch,
    setShowAll,
    refreshFocusStyles,
    renderAll
  });
}
