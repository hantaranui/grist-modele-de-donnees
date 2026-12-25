import { TABLES, tableById } from "./data/tables.js";
import { buildConnections, orphanTableIds, linkCountsByTable } from "./data/connections.js";
import { markBrokenReferences } from "./data/referenceIntegrity.js";
import { isEffectivelyEmpty } from "./data/documentState.js";
import { computeModelHealth } from "./data/health.js";
import { createState, resetPositions } from "./state.js";
import { renderLegend } from "./render/legend.js";
import { renderHealthPanel } from "./render/health.js";
import { renderSidebar, applySidebarSearch } from "./render/sidebar.js";
import { renderCards, attachCardBehaviors } from "./render/cards.js";
import { renderWires, updateWireVisibility } from "./render/wires.js";
import { exportFocusPdf, exportFullPdf } from "./render/pdfExport.js";
import { createTooltipController } from "./render/tooltip.js";
import { createDraftTableCard } from "./render/draftCard.js";
import { createDraftFieldRow, isChoiceLikeType } from "./render/draftField.js";
import { showConfirmDialog } from "./render/confirmDialog.js";
import { showLinkDraftDialog } from "./render/linkDraftDialog.js";
import { applyFocusStyles, focusTableIds, focusLinkedTablesOrdered, summarizeLinkedTables } from "./focus.js";
import { applySearchToCards, matchingTableIds, summarizeMatches } from "./search.js";
import { CARD_W } from "./constants.js";
import { cardHeight, focusLayout, searchLayout, shiftTablesBelow, FOCUS_MARGIN } from "./layout.js";
import {
  clampZoom,
  computeFitZoom,
  computeFocusZoom,
  needsFocusSummary,
  FOCUS_MIN_ZOOM,
  tablesBounds,
  wheelZoomFactor,
  ZOOM_STEP,
  SCROLL_ZOOM_RATIO
} from "./zoom.js";
import { isDrag, panScroll } from "./pan.js";
import { tableAnchor, elbowPath, canvasPointFromClient, focusWireRoutes } from "./geometry.js";
import { sanitizeLabel, parseChoiceOptions, applyActionsToGrist } from "./data/gristWrite.js";
import { loadFromGrist, fetchRawGristMetadata, fetchRawDataSectionsByTableRef } from "./data/gristSource.js";
import { buildDisplayTables } from "./data/displayModel.js";
import {
  createStagingState,
  isStagingEmpty,
  isStagedTableName,
  addStagedTable,
  removeStagedTable,
  addStagedField,
  removeStagedField,
  stagedFieldsForOwner,
  stagedFieldCount,
  stagedLinkCount,
  validateNewTableName,
  validateNewFieldName,
  buildSchemaSummaryText,
  resolveStagedFieldReferences
} from "./data/staging.js";
import {
  buildAddTableActions,
  buildAddColumnActions,
  buildVisibleColActions,
  buildRawDataFieldActions,
  resolveStagedTableNames,
  findMissingSchemaItems
} from "./data/schemaCommit.js";

const SVG_NS = "http://www.w3.org/2000/svg";

export function initApp(dom, rawTables = TABLES, options = {}) {
  const { isLiveGrist = false } = options;
  // Bande « Démonstration » : cachée dans Grist, visible ailleurs.
  dom.demoBanner.hidden = isLiveGrist;
  const tables = markBrokenReferences(rawTables);
  const state = createState(tables);

  dom.statTables.textContent = String(tables.length);
  dom.statFields.textContent = String(tables.reduce((n, t) => n + t.fields.length, 0));
  dom.statLinks.textContent = String(buildConnections(tables).length);

  // Attente (ms) après la dernière lettre tapée avant d'afficher les résultats.
  const SEARCH_DELAY = 250;
  let searchTimer = null;

  let toastTimer = null;
  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toast.classList.remove("is-visible"), 6000);
  }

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

  // Ouverture / fermeture d'un panneau du bas (Légende, Santé du modèle).
  // - Le bouton d'en-tête annonce son état avec aria-expanded.
  // - Échap referme le panneau si le focus est dedans, et rend le focus au bouton.
  function bindPanelToggle(panelEl, buttonEl) {
    buttonEl.addEventListener("click", () => {
      const isCollapsed = panelEl.classList.toggle("is-collapsed");
      buttonEl.setAttribute("aria-expanded", String(!isCollapsed));
    });
    panelEl.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || panelEl.classList.contains("is-collapsed")) return;
      panelEl.classList.add("is-collapsed");
      buttonEl.setAttribute("aria-expanded", "false");
      buttonEl.focus();
    });
  }

  renderLegend(dom.legendBody);
  bindPanelToggle(dom.legend, dom.legendToggle);

  // Recalcule « Santé du modèle ». À appeler quand les tables changent, jamais
  // dans renderAll : le panneau serait reconstruit à chaque affichage et le
  // clavier y perdrait sa place.
  function updateHealthPanel() {
    renderHealthPanel(dom.healthBody, computeModelHealth(tables), (tableId, fieldName) =>
      fieldName ? jumpToField(tableId, fieldName) : jumpTo(tableId)
    );
  }
  updateHealthPanel();
  // Même comportement que la légende.
  bindPanelToggle(dom.healthPanel, dom.healthToggle);

  const tooltip = createTooltipController(dom.tooltip, dom.ttTable, dom.ttName, dom.ttType, dom.ttExtra);

  function applyZoom() {
    dom.canvasContent.style.transform = `scale(${state.zoom})`;
    const zoomText = `${Math.round(state.zoom * 100)}%`;
    dom.zoomLevel.textContent = zoomText;
    // Le nom accessible commence par le texte visible, écrit exactement pareil.
    dom.zoomLevel.setAttribute("aria-label", `${zoomText} — Réinitialiser le zoom`);
  }

  function setZoom(value) {
    state.zoom = clampZoom(value);
    applyZoom();
  }

  // Zoom centré sur un point donné (coordonnées écran) : le point sous le
  // curseur reste visuellement fixe pendant le zoom (molette + Ctrl/Cmd).
  function setZoomAround(value, clientX, clientY) {
    const rect = dom.canvasWrap.getBoundingClientRect();
    const contentX = (dom.canvasWrap.scrollLeft + clientX - rect.left) / state.zoom;
    const contentY = (dom.canvasWrap.scrollTop + clientY - rect.top) / state.zoom;
    setZoom(value);
    dom.canvasWrap.scrollLeft = contentX * state.zoom - (clientX - rect.left);
    dom.canvasWrap.scrollTop = contentY * state.zoom - (clientY - rect.top);
  }

  function fitToView() {
    // En focus, « Ajuster » agit sur les tables affichées, avec leurs positions.
    const view = currentView(getDisplay());
    if (!view.tables.length) return;
    const bounds = tablesBounds(view.tables, view.positions, CARD_W, cardHeight);
    const viewport = { width: dom.canvasWrap.clientWidth, height: dom.canvasWrap.clientHeight };
    state.zoom = computeFitZoom(bounds, viewport);
    applyZoom();
    const contentW = (bounds.maxX - bounds.minX) * state.zoom;
    const contentH = (bounds.maxY - bounds.minY) * state.zoom;
    dom.canvasWrap.scrollLeft = bounds.minX * state.zoom - (viewport.width - contentW) / 2;
    dom.canvasWrap.scrollTop = bounds.minY * state.zoom - (viewport.height - contentH) / 2;
  }

  // Document vide (nouveau document, ou table par défaut jamais touchée) :
  // un guide de démarrage vaut mieux qu'un canvas vide et silencieux. Réévalué
  // à chaque rendu (pas figé à l'ouverture) : dès qu'une vraie table apparaît
  // (première validation réussie) ou qu'un brouillon est en cours, cet écran
  // ne doit plus jamais recouvrir le canvas.
  function updateEmptyStateOverlay() {
    const shouldShow = isEffectivelyEmpty(tables) && !state.editMode && isStagingEmpty(state.staging);
    dom.emptyState.classList.toggle("is-visible", shouldShow);
    // « inert » : zone impossible à cliquer et à atteindre au clavier.
    [dom.sidebar, dom.canvasWrap, dom.legend, dom.healthPanel, dom.zoomControls].forEach((el) => {
      el.toggleAttribute("inert", shouldShow);
    });
  }

  function updateStagingToolbar() {
    const empty = isStagingEmpty(state.staging);
    dom.stagingCount.hidden = empty;
    dom.discardStagingBtn.hidden = empty;
    dom.commitSchemaBtn.hidden = empty;
    if (empty) return;
    const linkCount = stagedLinkCount(state.staging);
    const fieldCount = stagedFieldCount(state.staging) - linkCount;
    const tableCount = state.staging.tables.length;
    const parts = [];
    if (tableCount) parts.push(`${tableCount} table${tableCount > 1 ? "s" : ""}`);
    if (fieldCount) parts.push(`${fieldCount} champ${fieldCount > 1 ? "s" : ""}`);
    if (linkCount) parts.push(`${linkCount} liaison${linkCount > 1 ? "s" : ""}`);
    dom.stagingCount.textContent = `${parts.join(", ")} en attente`;
  }

  // ---------- Mode focus rangé ----------
  // Marge au-dessus de la table choisie quand tout ne tient pas à l'écran
  // (moitié du « padding » de computeFitZoom, qui vaut 60).
  const FOCUS_TOP_PADDING = 30;

  // Ce qu'il faut afficher à cet instant :
  // - en focus : la table choisie et ses tables liées, avec state.focusPositions ;
  // - résultats de recherche : les tables trouvées, avec state.searchView.positions ;
  // - sinon : tout, avec state.positions.
  // Seules les liaisons dont les deux tables sont affichées sont gardées.
  function currentView(display) {
    if (!state.focusPositions && state.searchView) return searchResultView(display);
    if (!state.focusPositions) {
      return { tables: display.displayTables, connections: display.displayConnections, positions: state.positions };
    }
    // En focus : tables et liaisons résumées si le résumé a été choisi à l'entrée.
    const { displayTables, displayConnections } = focusSource(display);
    const ids = focusTableIds(displayConnections, state.focused);
    const tables = displayTables.filter((t) => ids.has(t.id));
    const shown = new Set(tables.map((t) => t.id));
    const connections = displayConnections.filter((c) => shown.has(c.from) && shown.has(c.to));
    return { tables, connections, positions: state.focusPositions };
  }

  // ---------- Résultats de recherche ----------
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
    const full = pick(display.displayTables);
    const viewport = { width: dom.canvasWrap.clientWidth, height: dom.canvasWrap.clientHeight };
    const fullPositions = searchLayout(full);
    const fits = !needsFocusSummary(tablesBounds(full, fullPositions, CARD_W, cardHeight), viewport);
    if (fits) return { query, isSummarized: false, positions: fullPositions };
    return { query, isSummarized: true, positions: searchLayout(pick(summarizeMatches(display.displayTables, query))) };
  }

  // Affiche et cadre les résultats (jamais en mode édition ni en focus).
  function showSearchResults() {
    if (state.editMode || state.focusPositions || state.search.trim() === "") return;
    const searchView = computeSearchView(getDisplay(), state.search);
    // Aucun résultat : toutes les tables, estompées, avec la vue d'avant.
    if (!searchView) {
      closeSearchResults();
      return;
    }
    // Vue d'avant : mémorisée une seule fois, au premier affichage des résultats.
    if (!state.searchView) {
      state.searchMemory = { zoom: state.zoom, scrollLeft: dom.canvasWrap.scrollLeft, scrollTop: dom.canvasWrap.scrollTop };
    }
    state.searchView = searchView;
    renderAll();
    fitToView();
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
    renderAll();
    restoreView(memory);
  }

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

  // Positions réellement affichées : focus, sinon résultats de recherche, sinon
  // positions normales (déplacement des cartes et taille du canvas).
  function currentPositions() {
    return state.focusPositions || (state.searchView && state.searchView.positions) || state.positions;
  }

  // Calcule le rangement du focus dans state.focusPositions (jamais dans state.positions).
  function computeFocusPositions(rawDisplay) {
    const display = focusSource(rawDisplay); // résumé inclus s'il est actif
    const focusedTable = tableById(display.displayTables, state.focused);
    const linked = focusLinkedTablesOrdered(display.displayTables, display.displayConnections, state.focused);
    state.focusPositions = focusLayout(focusedTable, linked);
  }

  // Dessine les liaisons de la vue courante (avec côtés et voies en focus).
  function drawWires(view) {
    const routes = state.focusPositions ? focusWireRoutes(view.connections, view.positions, state.focused) : null;
    renderWires(dom.wires, view.connections, view.positions, routes);
    updateWireVisibility(dom.wires, view.connections, state);
    applyFocusStyles(dom.canvasContent, view.connections, state.focused);
  }

  // En focus, canvas-content est agrandi pour garder FOCUS_MARGIN de libre
  // après les cartes (à droite et en bas) : sans cela, on ne pourrait pas
  // centrer le schéma. Hors focus, c'est updateCanvasSize qui donne la taille.
  function updateFocusCanvasSize(tablesShown) {
    const bounds = tablesBounds(tablesShown, state.focusPositions, CARD_W, cardHeight);
    dom.canvasContent.style.width = `${bounds.maxX + FOCUS_MARGIN}px`;
    dom.canvasContent.style.height = `${bounds.maxY + FOCUS_MARGIN}px`;
  }

  // Hors focus et hors résultats de recherche : place libre (px) gardée à droite
  // et en bas des dernières tables affichées, pour continuer à défiler après elles.
  const CANVAS_MARGIN = 600;
  function updateCanvasSize(tablesShown) {
    if (!tablesShown.length) return;
    const bounds = tablesBounds(tablesShown, currentPositions(), CARD_W, cardHeight);
    // Résultats de recherche : même marge que le focus, pour pouvoir les centrer.
    const margin = state.searchView ? FOCUS_MARGIN : CANVAS_MARGIN;
    dom.canvasContent.style.width = `${bounds.maxX + margin}px`;
    dom.canvasContent.style.height = `${bounds.maxY + margin}px`;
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
    // Annonce aux lecteurs d'écran lequel des deux modes est actif.
    dom.modeAllBtn.setAttribute("aria-pressed", String(showAll));
    dom.modeFocusBtn.setAttribute("aria-pressed", String(!showAll));
  }

  // On télécharge ce qu'on regarde : « Toutes les liaisons » donne le modèle
  // entier, une table choisie donne son focus, sinon le bouton est grisé.
  function updateDownloadButton() {
    // Un brouillon n'existe pas encore dans Grist : pas de PDF tant qu'il est là.
    const hasDraft = !isStagingEmpty(state.staging);
    const canDownloadFull = !hasDraft && state.showAll && tables.length > 0;
    const canDownloadFocus = !hasDraft && !state.showAll && Boolean(state.focusPositions && state.focused);
    dom.downloadPdf.disabled = !(canDownloadFull || canDownloadFocus);
    if (canDownloadFull) dom.downloadPdf.title = "Télécharger le modèle entier en PDF";
    else if (canDownloadFocus) dom.downloadPdf.title = "Télécharger le focus en PDF";
    else if (hasDraft) dom.downloadPdf.title = "Validez ou annulez d'abord le brouillon du mode édition";
    else if (tables.length === 0) dom.downloadPdf.title = "Aucune table à télécharger";
    else if (state.editMode) dom.downloadPdf.title = "Passez sur « Toutes les liaisons » pour télécharger le modèle entier";
    else dom.downloadPdf.title = "Choisissez une table, ou passez sur « Toutes les liaisons »";
  }

  // Crée le PDF du focus. Renvoie le nom du fichier.
  function downloadFocusPdf() {
    const display = getDisplay();
    const view = currentView(display);
    // Les vraies tables complètes (tous les champs), même si l'écran les résume.
    const shownIds = new Set(view.tables.map((t) => t.id));
    const fullTables = display.displayTables.filter((t) => shownIds.has(t.id));
    const routes = focusWireRoutes(view.connections, view.positions, state.focused);
    return exportFocusPdf({
      shownTables: view.tables,
      fullTables,
      connections: view.connections,
      positions: view.positions,
      routes,
      focusedId: state.focused,
      date: new Date()
    });
  }

  // Télécharge ce qu'on regarde, puis prévient avec un message.
  function downloadPdf() {
    if (dom.downloadPdf.disabled) return;
    try {
      // Le bouton est grisé s'il y a un brouillon : le PDF ne montre que de vraies tables.
      const fileName = state.showAll ? exportFullPdf({ tables, date: new Date() }) : downloadFocusPdf();
      showToast(`PDF téléchargé : ${fileName}`);
    } catch {
      // Rien n'est écrit dans la console : le message suffit à l'utilisateur.
      showToast("Le PDF n'a pas pu être créé.");
    }
  }

  dom.downloadPdf.addEventListener("click", downloadPdf);

  function renderAll() {
    // Les cartes vont être recréées : plus d'infobulle ni de liaison survolée.
    tooltip.hide();
    state.hoveredConn = null;
    const display = getDisplay();
    const { displayTables, displayConnections, displayOrphanIds } = display;
    // Taille des étoiles : on compte TOUTES les liaisons, pas seulement celles de
    // la vue en focus. Sinon l'étoile changerait de taille en entrant dans le focus.
    const linkCounts = linkCountsByTable(displayTables, displayConnections);

    // En focus : si la table choisie a disparu, on quitte le focus ; si une
    // table affichée n'a pas encore de place dans le focus, on range de nouveau.
    let memoryToRestore = null;
    if (state.focusPositions) {
      if (!tableById(displayTables, state.focused)) {
        memoryToRestore = clearFocusState();
      } else if (currentView(display).tables.some((t) => !state.focusPositions[t.id])) {
        computeFocusPositions(display);
      }
    } else if (state.focused && !tableById(displayTables, state.focused)) {
      // Mode édition : la table choisie a été supprimée, on retire aussi le badge.
      state.focused = null;
      dom.focusBanner.classList.remove("is-visible");
    }
    // Plus aucun résultat (document relu) : toutes les tables reviennent, avec la vue d'avant.
    if (!state.focusPositions && state.searchView && searchResultView(display).tables.length === 0) {
      memoryToRestore = state.searchMemory;
      state.searchView = null;
      state.searchMemory = null;
    }
    // Résultats de recherche : si une table trouvée n'a pas encore de place, on range de nouveau.
    if (!state.focusPositions && state.searchView && searchResultView(display).tables.some((t) => !state.searchView.positions[t.id])) {
      state.searchView = computeSearchView(display, state.searchView.query);
    }
    const view = currentView(display);
    if (state.focusPositions) updateFocusCanvasSize(view.tables);
    else updateCanvasSize(view.tables);

    renderSidebar(
      dom.sidebar,
      displayTables,
      state.focused,
      (id) => setFocus(state.focused === id ? null : id),
      displayOrphanIds
    );
    renderCards(dom.canvasContent, view.tables, view.positions, displayOrphanIds, state.editMode, linkCounts);
    attachCardBehaviors(
      dom.canvasContent,
      currentPositions,
      {
        onAddField: (tableId, rowEl) => startFieldDraft(tableId, rowEl),
        onRemoveStagedTable: (tableId) => removeStagedTableAndRerender(tableId),
        onRemoveStagedField: (tableId, fieldName) => removeStagedFieldAndRerender(tableId, fieldName),
        onLinkDragStart: (tableId, clientX, clientY) => startLinkDrag(tableId, clientX, clientY),
        onCardMoved: () => {
          // En focus, seule state.focusPositions a bougé ; les liaisons suivent.
          if (state.focusPositions) updateFocusCanvasSize(view.tables);
          else updateCanvasSize(view.tables);
          drawWires({ ...view, positions: currentPositions() });
        },
        onCardToggled: (id) => setFocus(state.focused === id ? null : id),
        // « + n autres champs » déplie la table, « Réduire » la replie :
        // dans les deux cas le focus ne change pas. Dans les résultats de
        // recherche (hors focus), « + n autres champs » ouvre le focus de la table.
        onSummaryExpand: (id) => (state.focusPositions ? setExpanded(id, true) : setFocus(id)),
        onSummaryCollapse: (id) => setExpanded(id, false),
        onFieldHover: (row) => {
          const table = tableById(displayTables, row.dataset.table);
          const field = table.fields.find((f) => f.name === row.dataset.field);
          tooltip.show(field, table.id);
        },
        onFieldMove: (event) => tooltip.move(event),
        onFieldLeave: () => tooltip.hide(),
        onRefEnter: (row) => {
          state.hoveredConn = `${row.dataset.table}.${row.dataset.field}`;
          updateWireVisibility(dom.wires, view.connections, state);
        },
        onRefLeave: () => {
          state.hoveredConn = null;
          updateWireVisibility(dom.wires, view.connections, state);
        },
        onRefJump: (targetId) => jumpTo(targetId),
        onTableHover: (tableId) => tooltip.showTable(tableById(displayTables, tableId)),
        onTableMove: (event) => tooltip.move(event),
        onTableLeave: () => tooltip.hide()
      },
      () => state.zoom
    );
    drawWires(view);
    updateDownloadButton();
    updateStagingToolbar();
    updateEmptyStateOverlay();
    // Le texte cherché reste appliqué après chaque nouvel affichage.
    applySearch(displayTables, true);
    if (memoryToRestore) restoreView(memoryToRestore);
  }

  // Relit l'état réel du document Grist et rafraîchit l'affichage en place,
  // sans rechargement de page — utilisé juste après une écriture réelle pour
  // vérifier ce qui a vraiment été appliqué avant de l'afficher comme tel
  // (jamais de succès supposé en silence). Plus fiable qu'un rechargement de
  // page (qui repasse par toute la poignée de main Grist) et ça préserve la
  // disposition du canvas (zoom, cartes déplacées à la main).
  async function refreshFromGrist() {
    const freshTables = markBrokenReferences(await loadFromGrist());

    // Une table déjà connue garde sa position (éventuellement déplacée à la
    // main) ; seule une table tout juste apparue reçoit la position calculée
    // par la disposition automatique.
    freshTables.forEach((t) => {
      if (!state.positions[t.id]) {
        state.positions[t.id] = { x: t.x, y: t.y };
        state.defaultPositions[t.id] = { x: t.x, y: t.y };
      }
    });

    tables.length = 0;
    tables.push(...freshTables);

    dom.statTables.textContent = String(tables.length);
    dom.statFields.textContent = String(tables.reduce((n, t) => n + t.fields.length, 0));
    dom.statLinks.textContent = String(buildConnections(tables).length);
    updateHealthPanel();

    renderAll();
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

  // Remet les cartes (grisées ou non), les liaisons et la barre latérale
  // d'accord avec state.focused, sans toucher aux positions ni à la vue.
  function refreshFocusStyles() {
    const { displayTables, displayConnections, displayOrphanIds } = getDisplay();
    applyFocusStyles(dom.canvasContent, displayConnections, state.focused);
    updateWireVisibility(dom.wires, displayConnections, state);
    updateDownloadButton();
    renderSidebar(
      dom.sidebar,
      displayTables,
      state.focused,
      (rowId) => setFocus(state.focused === rowId ? null : rowId),
      displayOrphanIds
    );
    applySidebarSearch(dom.sidebar, displayTables, state.search);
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

  // Rend le zoom et le défilement mémorisés (à appeler une fois les cartes affichées).
  function restoreView(memory) {
    state.zoom = memory.zoom;
    applyZoom();
    dom.canvasWrap.scrollLeft = memory.scrollLeft;
    dom.canvasWrap.scrollTop = memory.scrollTop;
  }

  // Zoom du focus puis centrage. Tout tient au plancher de zoom : on centre
  // l'ensemble. Sinon : la table choisie, centrée en largeur, en-tête visible en haut.
  function frameFocusView(view) {
    const bounds = tablesBounds(view.tables, view.positions, CARD_W, cardHeight);
    const viewport = { width: dom.canvasWrap.clientWidth, height: dom.canvasWrap.clientHeight };
    const allFit = computeFitZoom(bounds, viewport) >= FOCUS_MIN_ZOOM;
    state.zoom = computeFocusZoom(bounds, viewport);
    applyZoom();
    if (allFit) {
      const contentW = (bounds.maxX - bounds.minX) * state.zoom;
      const contentH = (bounds.maxY - bounds.minY) * state.zoom;
      dom.canvasWrap.scrollLeft = bounds.minX * state.zoom - (viewport.width - contentW) / 2;
      dom.canvasWrap.scrollTop = bounds.minY * state.zoom - (viewport.height - contentH) / 2;
    } else {
      const pos = view.positions[state.focused];
      dom.canvasWrap.scrollLeft = (pos.x + CARD_W / 2) * state.zoom - viewport.width / 2;
      dom.canvasWrap.scrollTop = pos.y * state.zoom - FOCUS_TOP_PADDING;
    }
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
      const t = tableById(focusSource(getDisplay()).displayTables, tableId);
      return t ? cardHeight(t) : 0;
    };
    const before = heightOf();
    if (expand) state.expandedIds.add(tableId);
    else state.expandedIds.delete(tableId);
    const delta = heightOf() - before;
    if (delta !== 0) state.focusPositions = shiftTablesBelow(state.focusPositions, tableId, delta);

    // Le défilement est mémorisé : réafficher les cartes ne doit pas faire bouger la vue.
    const { scrollLeft, scrollTop } = dom.canvasWrap;
    renderAll();
    dom.canvasWrap.scrollLeft = scrollLeft;
    dom.canvasWrap.scrollTop = scrollTop;

    // Bouton inverse : « Réduire » après un dépliage, la ligne « + n » après une réduction.
    const selector = expand ? ".collapse-btn" : ".summary-row";
    const button = dom.canvasContent.querySelector(`.table-card[data-id="${CSS.escape(tableId)}"] ${selector}`);
    if (button) button.focus({ preventScroll: true });
  }

  // Entre dans le focus rangé (hors mode édition), ou passe d'un focus à un autre.
  function enterFocus(id) {
    const display = getDisplay();
    if (!tableById(display.displayTables, id)) return;
    if (state.focused === id && state.focusPositions) return; // déjà en focus sur cette table
    // Mémoire du zoom et du défilement : seulement au premier focus.
    if (!state.focusMemory) {
      state.focusMemory = {
        zoom: state.zoom,
        scrollLeft: dom.canvasWrap.scrollLeft,
        scrollTop: dom.canvasWrap.scrollTop
      };
    }
    state.focused = id;
    setShowAll(false); // choisir une table revient en « Mode focus »
    state.expandedIds.clear(); // un autre focus : plus aucune table dépliée
    dom.focusBanner.classList.add("is-visible");
    dom.focusName.textContent = id;
    // 1) Rangement complet (sans résumé) pour mesurer ce qu'il faudrait afficher.
    state.focusSummarized = false;
    computeFocusPositions(display);
    // 2) Si cela serait illisible (zoom d'ajustement sous le plancher), on résume
    //    les tables liées et on range de nouveau. Le choix reste le même jusqu'à
    //    la sortie de ce focus. Sans taille d'écran connue (0), on ne résume pas.
    const fullView = { ...currentView(display), positions: state.focusPositions };
    const viewport = { width: dom.canvasWrap.clientWidth, height: dom.canvasWrap.clientHeight };
    if (viewport.width > 0 && viewport.height > 0) {
      const bounds = tablesBounds(fullView.tables, state.focusPositions, CARD_W, cardHeight);
      if (needsFocusSummary(bounds, viewport)) {
        state.focusSummarized = true;
        computeFocusPositions(display);
      }
    }
    renderAll();
    frameFocusView(currentView(display));
  }

  // Quitte le focus : retour aux résultats de recherche s'il y en a, sinon aux
  // positions de state.positions ; puis le zoom et le défilement d'avant reviennent.
  function leaveFocus() {
    if (!state.focusPositions) {
      // Pas de rangement (hors focus ou mode édition) : seulement la sélection.
      state.focused = null;
      dom.focusBanner.classList.remove("is-visible");
      refreshFocusStyles();
      return;
    }
    const memory = clearFocusState();
    renderAll();
    if (memory) restoreView(memory);
  }

  function setFocus(id) {
    if (!id) {
      leaveFocus();
      // Clic très rapide pendant une recherche : les résultats n'étaient pas encore rassemblés.
      if (!state.searchView) showSearchResults();
    } else if (state.editMode) {
      // Mode édition : ancien comportement (cartes grisées, rien ne bouge).
      state.focused = id;
      setShowAll(false); // choisir une table revient en « Mode focus »
      dom.focusBanner.classList.add("is-visible");
      dom.focusName.textContent = id;
      refreshFocusStyles();
    } else {
      enterFocus(id);
    }
  }

  // ---------- Mode édition ----------
  // Première protection contre une écriture involontaire dans Grist : en
  // dehors de ce mode, rien de tout ceci n'est même accessible (aucune
  // interaction de création possible).
  function setEditMode(on) {
    if (on) closeSearchResults(); // en édition, la recherche estompe seulement
    // Activer ou quitter le mode édition retire aussi le focus.
    if (state.focused) leaveFocus();
    state.editMode = on;
    dom.editModeToggle.classList.toggle("is-active", on);
    dom.editModeToggle.setAttribute("aria-pressed", String(on));
    dom.editModeBanner.classList.toggle("is-visible", on);
    if (!on) activeDraftCancel?.();
    renderAll();
    if (!on) showSearchResults(); // un mot est peut-être encore cherché
  }

  dom.editModeToggle.addEventListener("click", () => setEditMode(!state.editMode));

  // Un seul brouillon éphémère (formulaire de nom) à la fois : pas d'actions
  // groupées, chaque ajout au brouillon reste unitaire et
  // délibéré. Le brouillon de schéma lui-même (state.staging) n'a pas cette
  // limite : on peut y accumuler autant de tables/champs/liaisons qu'on veut
  // avant de valider.
  let activeDraftCancel = null;

  function setActiveDraft(cancelFn) {
    activeDraftCancel = cancelFn;
    dom.canvasContent.classList.add("is-drafting");
    dom.newTableBtn.disabled = true;
  }

  function clearActiveDraft() {
    activeDraftCancel = null;
    dom.canvasContent.classList.remove("is-drafting");
    dom.newTableBtn.disabled = false;
  }

  // Petit formulaire éphémère pour nommer une nouvelle table brouillon —
  // rien n'est écrit dans Grist ici, seulement ajouté à state.staging.
  function startNewTableDraft() {
    if (activeDraftCancel) return;
    const rect = dom.canvasWrap.getBoundingClientRect();
    const zoom = state.zoom || 1;
    // Décale chaque nouvelle table en cascade par rapport aux précédentes
    // déjà en brouillon : sans ça, plusieurs clics sur "Nouvelle table" sans
    // bouger la vue empilent toutes les cartes exactement au même endroit.
    const cascade = state.staging.tables.length * 60;
    const x = Math.max(0, (dom.canvasWrap.scrollLeft + rect.width / 2) / zoom - CARD_W / 2) + cascade;
    const y = Math.max(0, (dom.canvasWrap.scrollTop + rect.height / 2) / zoom - 40) + cascade;
    const card = createDraftTableCard({ x, y });
    dom.canvasContent.appendChild(card);
    setActiveDraft(cancelDraftTable);

    const input = card.querySelector(".draft-name-input");
    const addBtn = card.querySelector(".draft-create");
    const cancelBtn = card.querySelector(".draft-cancel");
    const errorEl = card.querySelector(".draft-error");

    input.addEventListener("input", () => {
      addBtn.disabled = sanitizeLabel(input.value).length === 0;
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !addBtn.disabled) addToStage();
      if (e.key === "Escape") cancelDraftTable();
    });
    cancelBtn.addEventListener("click", () => cancelDraftTable());
    addBtn.addEventListener("click", addToStage);
    input.focus();

    function cancelDraftTable() {
      card.remove();
      clearActiveDraft();
    }

    function addToStage() {
      const name = sanitizeLabel(input.value);
      if (!name) return;
      const error = validateNewTableName(state.staging, tables, name);
      if (error) {
        errorEl.hidden = false;
        errorEl.textContent = error;
        return;
      }
      state.staging = addStagedTable(state.staging, name);
      state.positions[name] = { x, y };
      state.defaultPositions[name] = { x, y };
      cancelDraftTable();
      renderAll();
    }
  }

  dom.newTableBtn.addEventListener("click", () => startNewTableDraft());

  // Petit formulaire éphémère pour nommer un nouveau champ (sur une table
  // réelle ou elle-même en brouillon) — même principe, rien n'est encore
  // écrit dans Grist.
  function startFieldDraft(tableId, addRowEl) {
    if (activeDraftCancel) return;
    const owner = isStagedTableName(state.staging, tableId)
      ? { kind: "staged", id: tableId }
      : { kind: "real", id: tableId };
    const row = createDraftFieldRow();
    addRowEl.insertAdjacentElement("beforebegin", row);
    addRowEl.hidden = true;
    // Le formulaire de champ (plusieurs lignes) grandit la carte au-delà de
    // sa hauteur habituelle : sans ça, ses propres boutons peuvent se
    // retrouver sous la carte suivante dans une disposition dense.
    const card = addRowEl.closest(".table-card");
    if (card) card.style.zIndex = "20";
    setActiveDraft(cancelFieldDraft);

    const nameInput = row.querySelector(".draft-field-name");
    const typeSelect = row.querySelector(".draft-field-type");
    const choicesInput = row.querySelector(".draft-field-choices");
    const addBtn = row.querySelector(".draft-field-create");
    const cancelBtn = row.querySelector(".draft-field-cancel");
    const errorEl = row.querySelector(".draft-field-error");

    function updateChoicesVisibility() {
      choicesInput.hidden = !isChoiceLikeType(typeSelect.value);
    }

    nameInput.addEventListener("input", () => {
      addBtn.disabled = sanitizeLabel(nameInput.value).length === 0;
    });
    nameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !addBtn.disabled) addToStage();
      if (e.key === "Escape") cancelFieldDraft();
    });
    typeSelect.addEventListener("change", updateChoicesVisibility);
    choicesInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !addBtn.disabled) addToStage();
      if (e.key === "Escape") cancelFieldDraft();
    });
    cancelBtn.addEventListener("click", () => cancelFieldDraft());
    addBtn.addEventListener("click", addToStage);
    nameInput.focus();

    function cancelFieldDraft() {
      row.remove();
      addRowEl.hidden = false;
      if (card) card.style.zIndex = "";
      clearActiveDraft();
    }

    function addToStage() {
      const name = sanitizeLabel(nameInput.value);
      if (!name) return;
      const error = validateNewFieldName(state.staging, tables, owner, name);
      if (error) {
        errorEl.hidden = false;
        errorEl.textContent = error;
        return;
      }
      const type = typeSelect.value;
      const choices = isChoiceLikeType(type) ? parseChoiceOptions(choicesInput.value) : [];
      state.staging = addStagedField(state.staging, owner, { name, type, choices });
      cancelFieldDraft();
      renderAll();
    }
  }

  function removeStagedTableAndRerender(tableId) {
    state.staging = removeStagedTable(state.staging, tableId);
    renderAll();
  }

  function removeStagedFieldAndRerender(tableId, fieldName) {
    const owner = isStagedTableName(state.staging, tableId)
      ? { kind: "staged", id: tableId }
      : { kind: "real", id: tableId };
    state.staging = removeStagedField(state.staging, owner, fieldName);
    renderAll();
  }

  // ---------- Tracer une liaison ----------
  // Poignée dédiée sur chaque carte (voir render/cards.js) : mousedown y
  // démarre le tracé, indépendant du déplacement de carte (en-tête). Un trait
  // temporaire suit la souris jusqu'au relâchement sur une autre carte (ou
  // la même — une auto-référence est un cas réel et courant dans Grist).
  let linkDragState = null; // { sourceId, path }

  function startLinkDrag(sourceId, clientX, clientY) {
    if (activeDraftCancel) return;
    const path = document.createElementNS(SVG_NS, "path");
    path.classList.add("wire", "is-drawing");
    dom.wires.appendChild(path);
    linkDragState = { sourceId, path };
    updateLinkDragPath(clientX, clientY);
  }

  function updateLinkDragPath(clientX, clientY) {
    if (!linkDragState) return;
    const rect = dom.canvasWrap.getBoundingClientRect();
    const a = tableAnchor(state.positions, linkDragState.sourceId, 0);
    const b = canvasPointFromClient(
      clientX,
      clientY,
      rect,
      dom.canvasWrap.scrollLeft,
      dom.canvasWrap.scrollTop,
      state.zoom || 1
    );
    linkDragState.path.setAttribute("d", elbowPath(a, b));
  }

  function cancelLinkDrag() {
    if (!linkDragState) return;
    linkDragState.path.remove();
    linkDragState = null;
  }

  window.addEventListener("mousemove", (e) => {
    if (!linkDragState) return;
    updateLinkDragPath(e.clientX, e.clientY);
  });

  window.addEventListener("mouseup", (e) => {
    if (!linkDragState) return;
    const { sourceId, path } = linkDragState;
    path.remove();
    linkDragState = null;
    const targetCard = e.target.closest(".table-card");
    if (!targetCard) return; // relâché en dehors d'une carte : annulation silencieuse
    openLinkDraft(sourceId, targetCard.dataset.id);
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") cancelLinkDrag();
  });

  // Boîte de nommage affichée après un tracé réussi (voir
  // render/linkDraftDialog.js) : ajoute un champ Référence/Référence
  // multiple en brouillon sur la table source, ciblant la table de dépose.
  // Noms des champs déjà connus sur la table cible (réels ou eux-mêmes en
  // brouillon) — propose une "colonne à afficher" pour la liaison (visibleCol,
  // voir data/schemaCommit.js), à défaut de quoi Grist affiche l'identifiant
  // interne brut — repéré en pratique sur un vrai document.
  function targetFieldNames(targetId) {
    if (isStagedTableName(state.staging, targetId)) {
      return stagedFieldsForOwner(state.staging, "staged", targetId).map((f) => f.name);
    }
    const table = tableById(tables, targetId);
    return table ? table.fields.map((f) => f.name) : [];
  }

  function openLinkDraft(sourceId, targetId) {
    showLinkDraftDialog(dom, {
      sourceLabel: sourceId,
      targetLabel: targetId,
      defaultName: targetId,
      displayFieldOptions: targetFieldNames(targetId),
      onSubmit: (rawName, type, displayField) => {
        const name = sanitizeLabel(rawName);
        if (!name) return { error: "Le nom du champ ne peut pas être vide." };
        const owner = isStagedTableName(state.staging, sourceId)
          ? { kind: "staged", id: sourceId }
          : { kind: "real", id: sourceId };
        const error = validateNewFieldName(state.staging, tables, owner, name);
        if (error) return { error };
        const ref = isStagedTableName(state.staging, targetId)
          ? { kind: "staged", id: targetId }
          : { kind: "real", id: targetId };
        state.staging = addStagedField(state.staging, owner, { name, type, ref, displayField });
        renderAll();
      }
    });
  }

  // ---------- Validation du brouillon de schéma ----------
  function commitSchema() {
    if (isStagingEmpty(state.staging)) return;
    const summary = buildSchemaSummaryText(state.staging);
    showConfirmDialog(dom, {
      message: isLiveGrist
        ? `Valider ce schéma dans le document Grist ?\n\n${summary}`
        : `Simuler la validation de ce schéma ? Hors document Grist ici : rien n'est écrit, c'est un aperçu local.\n\n${summary}`,
      confirmLabel: "Valider",
      onConfirm: () => submitSchema()
    });
  }

  // Simulation hors document Grist (développement local sans iframe) :
  // applique le brouillon aux données locales et rafraîchit l'affichage,
  // sans rien écrire réellement nulle part.
  function applyStagingLocally(staging) {
    staging.tables.forEach((t) => {
      tables.push({ id: t.name, group: t.group, fields: [] });
      state.positions[t.name] = state.positions[t.name] || { x: 0, y: 0 };
      state.defaultPositions[t.name] = state.defaultPositions[t.name] || { x: 0, y: 0 };
    });
    staging.fields.forEach((f) => {
      const table = tableById(tables, f.owner.id);
      if (!table) return;
      const field = { name: f.name, type: f.type };
      if (f.ref) field.ref = f.ref.id;
      // Colonne à afficher : sans elle, « Santé du modèle » compte la liaison
      // comme affichant l'identifiant de ligne.
      if (f.displayField) field.displayColumn = f.displayField;
      if (f.choices && f.choices.length) field.choices = f.choices;
      table.fields.push(field);
    });
    dom.statTables.textContent = String(tables.length);
    dom.statFields.textContent = String(tables.reduce((n, t) => n + t.fields.length, 0));
    dom.statLinks.textContent = String(buildConnections(tables).length);
    updateHealthPanel();
  }

  // Écrit le brouillon dans Grist en deux temps (voir data/schemaCommit.js
  // pour le détail et le compromis assumé) : d'abord les tables, puis — une
  // fois qu'elles existent réellement — les colonnes (simples et liaisons),
  // pour ne jamais supposer qu'une colonne peut viser une table créée juste
  // avant dans le même lot sans l'avoir vérifié.
  // isSubmitting : vrai pendant l'envoi, pour ne jamais envoyer le schéma deux fois.
  let isSubmitting = false;
  async function submitSchema() {
    if (isSubmitting) return;
    const stagingSnapshot = state.staging;

    if (!isLiveGrist) {
      applyStagingLocally(stagingSnapshot);
      state.staging = createStagingState();
      renderAll();
      showToast("Schéma ajouté (simulation locale, hors document Grist).");
      return;
    }

    dom.commitSchemaBtn.disabled = true;
    dom.discardStagingBtn.disabled = true;
    isSubmitting = true;
    let phase = "tables";
    try {
      const tableActions = buildAddTableActions(stagingSnapshot);
      // Champs résolus : owner/ref pointant vers des id réels plutôt que vers
      // le nom brouillon d'origine, une fois que sa table existe pour de vrai
      // (voir resolveStagedFieldReferences) — sans cette étape, une colonne
      // visant une table dont le nom demandé contenait un espace ou un autre
      // caractère non valide échoue avec "No such table" côté Grist, quel que
      // soit le nombre de tentatives (rien ne re-résout jamais ce nom).
      let resolvedFields = stagingSnapshot.fields;
      let resolvedTableNames = {};
      if (tableActions.length) {
        const { tableRows: beforeRows } = await fetchRawGristMetadata();
        await applyActionsToGrist(tableActions);
        // Les tables existent : une erreur à partir d'ici n'est plus « rien n'a été écrit ».
        phase = "relecture";
        const { tableRows: afterRows } = await fetchRawGristMetadata();
        resolvedTableNames = resolveStagedTableNames(stagingSnapshot.tables, beforeRows, afterRows);
        resolvedFields = resolveStagedFieldReferences(stagingSnapshot.fields, resolvedTableNames);
      }
      // Les tables existent désormais réellement : on retire cette partie du
      // brouillon ; les champs gardent leur résolution même si la phase 2
      // échoue et qu'il faut relancer juste elle (un nouveau submitSchema
      // relira ces owner/ref déjà réels, sans avoir besoin de tout refaire).
      state.staging = { tables: [], fields: resolvedFields };

      phase = "champs";
      const columnActions = buildAddColumnActions({ fields: resolvedFields });
      if (columnActions.length) await applyActionsToGrist(columnActions);
      // Le schéma existe désormais réellement (tables et colonnes) : le
      // brouillon est entièrement vidé à partir d'ici, quoi qu'il arrive à
      // la phase 3 ci-dessous (réglage cosmétique de la colonne affichée,
      // pas une donnée qui pourrait se retrouver en double si on retentait).
      state.staging = createStagingState();

      let extraStepsWarning = "";
      try {
        // Phase 3 (best-effort, en deux volets) : a) règle visibleCol sur les
        // liaisons pour lesquelles une colonne à afficher a été choisie ; b)
        // ajoute chaque colonne tout juste créée à la section "Données
        // brutes" de sa table, sans quoi elle n'apparaît dans aucune vue
        // existante avant une action manuelle dans Grist (repéré en
        // pratique). Les deux ont besoin des id internes tout juste créés,
        // d'où la relecture brute à ce stade.
        const { tableRows, columnRows } = await fetchRawGristMetadata();
        const visibleColActions = buildVisibleColActions({ fields: resolvedFields }, tableRows, columnRows);
        if (visibleColActions.length) await applyActionsToGrist(visibleColActions);

        const rawDataSectionByTableRef = await fetchRawDataSectionsByTableRef();
        const rawDataFieldActions = buildRawDataFieldActions(
          resolvedFields,
          tableRows,
          columnRows,
          rawDataSectionByTableRef
        );
        if (rawDataFieldActions.length) await applyActionsToGrist(rawDataFieldActions);
      } catch (extraStepsErr) {
        extraStepsWarning =
          " (certains réglages annexes — colonne à afficher des liaisons, visibilité dans Données brutes — n'ont pas pu être appliqués automatiquement ; vérifie dans Grist si besoin.)";
      }

      await refreshFromGrist();
      const { missingTables, missingFields } = findMissingSchemaItems(
        { tables: stagingSnapshot.tables, fields: resolvedFields },
        tables,
        resolvedTableNames
      );
      if (missingTables.length === 0 && missingFields.length === 0) {
        showToast(`Schéma validé — tout apparaît bien dans le document.${extraStepsWarning}`);
      } else {
        const parts = [];
        if (missingTables.length) parts.push(`tables : ${missingTables.join(", ")}`);
        if (missingFields.length) parts.push(`champs : ${missingFields.join(", ")}`);
        showToast(
          `Schéma envoyé, mais certains éléments n'apparaissent pas tels quels (${parts.join(" ; ")}) — vérifie dans Grist.`
        );
      }
    } catch (err) {
      const message = err && err.message ? err.message : err;
      if (phase === "tables") {
        showToast(`Échec de la création des tables : ${message} — le brouillon est conservé, rien n'a été écrit.`);
      } else if (phase === "relecture") {
        showToast(
          `Les tables ont été créées, mais le document n'a pas pu être relu : ${message}. Recharge le widget avant de continuer : valider de nouveau créerait ces tables en double.`
        );
      } else {
        showToast(
          `Les tables ont été créées, mais l'ajout des colonnes a échoué : ${message} — le brouillon des champs est conservé, tu peux réessayer.`
        );
        try {
          await refreshFromGrist();
        } catch {
          // Tant pis pour l'affichage immédiat des tables nouvellement créées
          // (elles sont bien réelles) : un rechargement manuel les montrera.
        }
      }
    } finally {
      isSubmitting = false;
      dom.commitSchemaBtn.disabled = false;
      dom.discardStagingBtn.disabled = false;
      renderAll();
    }
  }

  function discardStaging() {
    if (isStagingEmpty(state.staging)) return;
    state.staging = createStagingState();
    renderAll();
  }

  dom.commitSchemaBtn.addEventListener("click", () => commitSchema());
  dom.discardStagingBtn.addEventListener("click", () => discardStaging());

  dom.search.addEventListener("input", (e) => {
    state.search = e.target.value;
    clearTimeout(searchTimer);
    const isEmpty = state.search.trim() === "";
    if (!isEmpty && state.focusPositions) leaveFocus(); // chercher quitte le focus
    // Estompage immédiat ; les résultats s'affichent après une courte pause.
    applySearch(getDisplay().displayTables);
    if (isEmpty) closeSearchResults();
    else searchTimer = setTimeout(showSearchResults, SEARCH_DELAY);
  });

  dom.modeFocusBtn.addEventListener("click", () => {
    setShowAll(false);
    updateWireVisibility(dom.wires, currentView(getDisplay()).connections, state);
    updateDownloadButton();
  });

  dom.modeAllBtn.addEventListener("click", () => {
    setShowAll(true);
    if (state.focused) {
      leaveFocus(); // les deux modes s'excluent
      // Même rattrapage que dans setFocus : résultats pas encore rassemblés.
      if (!state.searchView) showSearchResults();
    }
    updateWireVisibility(dom.wires, currentView(getDisplay()).connections, state);
    updateDownloadButton();
  });

  dom.focusClear.addEventListener("click", () => setFocus(null));

  dom.resetLayout.addEventListener("click", () => {
    // « Réinitialiser » quitte d'abord le focus, vide la recherche, puis remet la
    // disposition automatique.
    if (state.focusPositions) leaveFocus();
    dom.search.value = "";
    state.search = "";
    closeSearchResults();
    applySearch(getDisplay().displayTables);
    const positions = resetPositions(state);
    dom.canvasContent.querySelectorAll(".table-card").forEach((card) => {
      const pos = positions[card.dataset.id];
      if (!pos) return;
      card.style.left = `${pos.x}px`;
      card.style.top = `${pos.y}px`;
    });
    // drawWires respecte le mode choisi : en « Mode focus », les liaisons restent masquées.
    drawWires(currentView(getDisplay()));
    updateCanvasSize(getDisplay().displayTables); // les tables ont changé de place
    fitToView();
  });

  // ---------- Tirer le fond ou le corps d'une table pour déplacer le schéma ----------
  // Le « fond » = canvas-wrap lui-même, canvas-content et le svg des liaisons
  // (quand le zoom est petit, canvas-content ne couvre qu'une partie de la zone).
  // On peut aussi tirer depuis les lignes d'une table (voir isCardBodyTarget).
  // Le titre d'une table, un champ de saisie, un bouton ou une barre de
  // défilement ne démarrent jamais ce glissement.
  // panState existe dès l'appui et jusqu'au relâchement :
  // { pointerId, x, y, scrollLeft, scrollTop, onBackground, isActive }
  // - onBackground : vrai si l'appui a eu lieu sur le fond, faux sur une table ;
  // - isActive : vrai quand le schéma suit vraiment la souris.
  let panState = null;

  function isBackgroundTarget(target) {
    return target === dom.canvasWrap || target === dom.canvasContent || target === dom.wires;
  }

  // Vrai si le clic tombe sur une barre de défilement de canvas-wrap : la zone
  // visible (clientWidth/clientHeight) exclut les barres.
  function isOnScrollbar(e) {
    const rect = dom.canvasWrap.getBoundingClientRect();
    return (
      e.clientX - rect.left >= dom.canvasWrap.clientWidth ||
      e.clientY - rect.top >= dom.canvasWrap.clientHeight
    );
  }

  // Vrai si l'appui a lieu sur les lignes d'une table, sauf sur un élément qui
  // a sa propre action (bouton, champ de saisie, ajout d'un champ).
  function isCardBodyTarget(target) {
    return Boolean(
      target.closest(".table-card:not(.is-draft) .card-body") &&
        !target.closest("button, input, select, textarea, .add-field-row, .is-draft-field")
    );
  }

  // Le schéma commence à suivre la souris.
  function activatePan() {
    panState.isActive = true;
    // Capture : on continue de recevoir le mouvement même hors de la zone.
    dom.canvasWrap.setPointerCapture(panState.pointerId);
    dom.canvasWrap.classList.add("is-panning");
  }

  dom.canvasWrap.addEventListener("pointerdown", (e) => {
    // Bouton gauche seulement, et un seul glissement à la fois.
    if (e.button !== 0 || (panState && panState.isActive)) return;
    const onBackground = isBackgroundTarget(e.target);
    if ((!onBackground && !isCardBodyTarget(e.target)) || isOnScrollbar(e)) return;
    panState = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      scrollLeft: dom.canvasWrap.scrollLeft,
      scrollTop: dom.canvasWrap.scrollTop,
      onBackground,
      isActive: false
    };
    // Depuis une table, on attend un vrai mouvement : sinon le clic sur une référence serait perdu.
    if (!onBackground) return;
    activatePan();
    // Empêche la sélection de texte, mais garde le focus clavier possible.
    e.preventDefault();
    dom.canvasWrap.focus({ preventScroll: true });
  });

  dom.canvasWrap.addEventListener("pointermove", (e) => {
    if (!panState || e.pointerId !== panState.pointerId) return;
    // Plus aucun bouton appuyé (relâchement manqué) : le schéma ne suit plus la souris.
    if (e.buttons === 0) { endPan(e, true); return; }
    // Appui sur une table, schéma pas encore en mouvement.
    if (!panState.isActive) {
      if (!isDrag(panState.x, panState.y, e.clientX, e.clientY)) return;
      tooltip.hide();
      activatePan();
    }
    const next = panScroll(panState, e.clientX, e.clientY);
    dom.canvasWrap.scrollLeft = next.scrollLeft;
    dom.canvasWrap.scrollTop = next.scrollTop;
  });

  // Fin du glissement (relâchement ou annulation par le système).
  function endPan(e, cancelled) {
    if (!panState || e.pointerId !== panState.pointerId) return;
    const wasDrag = isDrag(panState.x, panState.y, e.clientX, e.clientY);
    const { onBackground } = panState;
    panState = null;
    dom.canvasWrap.classList.remove("is-panning");
    // Un simple clic sur le fond quitte le focus ; un clic sur une ligne de
    // table ou un glissement ne le quitte jamais.
    if (onBackground && !cancelled && !wasDrag) setFocus(null);
  }
  dom.canvasWrap.addEventListener("pointerup", (e) => endPan(e, false));
  dom.canvasWrap.addEventListener("pointercancel", (e) => endPan(e, true));

  dom.zoomIn.addEventListener("click", () => setZoom(state.zoom * ZOOM_STEP));
  dom.zoomOut.addEventListener("click", () => setZoom(state.zoom / ZOOM_STEP));
  dom.zoomLevel.addEventListener("click", () => setZoom(1));
  dom.zoomFit.addEventListener("click", () => fitToView());

  dom.canvasWrap.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      // Pincement (ctrlKey) : delta brut. Cmd + molette : delta réduit
      // (SCROLL_ZOOM_RATIO) car la molette envoie de plus grandes valeurs.
      const delta = e.ctrlKey ? e.deltaY : e.deltaY * SCROLL_ZOOM_RATIO;
      const factor = wheelZoomFactor(delta, e.deltaMode);
      setZoomAround(state.zoom * factor, e.clientX, e.clientY);
    },
    { passive: false }
  );

  renderAll();

  // Le premier ajustement attend que canvas-wrap ait une taille réelle avant
  // de calculer le zoom/défilement : dans l'iframe d'un widget Grist, le
  // conteneur peut encore mesurer 0×0 au moment où ce script s'exécute, le
  // temps que Grist termine de dimensionner le widget. Sans cette garde, le
  // calcul se fait sur une taille nulle et les tables restent collées en
  // haut à gauche au lieu d'être centrées.
  if (dom.canvasWrap.clientWidth > 0 && dom.canvasWrap.clientHeight > 0) {
    fitToView();
  } else {
    const observer = new ResizeObserver(() => {
      if (dom.canvasWrap.clientWidth > 0 && dom.canvasWrap.clientHeight > 0) {
        observer.disconnect();
        fitToView();
      }
    });
    observer.observe(dom.canvasWrap);
  }

  return { state, setFocus };
}
