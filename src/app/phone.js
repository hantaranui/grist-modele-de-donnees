import { buildConnections, linkCountsByTable } from "../data/connections.js";
import { DEMO_START_TABLE, tableById } from "../data/tables.js";

// Écran tactile étroit (téléphone debout) ou très bas (téléphone couché).
const PHONE_SCREEN = "(pointer: coarse) and (max-width: 640px), (pointer: coarse) and (max-height: 500px)";

// Version téléphone : une table et ses tables liées, empilées, et les actions
// dans une barre en bas. L'affichage sur ordinateur n'est pas concerné.
export function setupPhone(app) {
  const { dom, state, tables } = app;
  const phoneScreen = window.matchMedia(PHONE_SCREEN);

  // Le mode édition est prévu pour la souris : il garde l'affichage d'ordinateur.
  const isPhone = () => phoneScreen.matches && !state.editMode;

  // Dernière table choisie : on y revient en fermant la recherche.
  let lastTableId = null;

  // Première table montrée : « Livres » dans la démonstration ; dans un
  // document Grist, celle qui a le plus de liaisons.
  function startTableId() {
    if (!app.isLiveGrist && tableById(tables, DEMO_START_TABLE)) return DEMO_START_TABLE;
    const counts = linkCountsByTable(tables, buildConnections(tables));
    const best = Math.max(...tables.map((t) => counts.get(t.id) ?? 0));
    return tables.find((t) => (counts.get(t.id) ?? 0) === best)?.id;
  }

  function showStartTable() {
    app.fitToView(); // vue rendue par « Tout voir »
    const id = tableById(tables, lastTableId) ? lastTableId : startTableId();
    if (id) app.setFocus(id);
  }

  /* ---- Volets : liste des tables, Légende, Santé ---- */

  const sheets = [
    { button: dom.phoneTablesBtn, panel: dom.sidebarPane, openClass: "is-open", first: dom.sidebarClose },
    { button: dom.phoneLegendBtn, panel: dom.legend, closedClass: "is-collapsed", first: dom.legendToggle },
    { button: dom.phoneHealthBtn, panel: dom.healthPanel, closedClass: "is-collapsed", first: dom.healthToggle }
  ];
  const isOpen = ({ panel, openClass, closedClass }) =>
    openClass ? panel.classList.contains(openClass) : !panel.classList.contains(closedClass);

  function setSheetOpen(sheet, open) {
    if (sheet.openClass) {
      sheet.panel.classList.toggle(sheet.openClass, open);
    } else {
      sheet.panel.classList.toggle(sheet.closedClass, !open);
      sheet.first.setAttribute("aria-expanded", String(open));
    }
    sheet.button.setAttribute("aria-expanded", String(open));
  }

  // Un seul volet ouvert à la fois ; null : tous fermés.
  function showSheet(sheetToOpen) {
    sheets.forEach((sheet) => setSheetOpen(sheet, sheet === sheetToOpen));
    document.body.classList.toggle("has-sheet", Boolean(sheetToOpen));
    if (sheetToOpen) sheetToOpen.first.focus({ preventScroll: true });
  }

  // Ferme le volet ouvert et rend le focus clavier à son bouton.
  function closeSheet() {
    const opened = sheets.find((sheet) => sheet.button.getAttribute("aria-expanded") === "true");
    showSheet(null);
    if (opened) opened.button.focus({ preventScroll: true });
  }

  sheets.forEach((sheet) => {
    sheet.button.addEventListener("click", () => (isOpen(sheet) ? closeSheet() : showSheet(sheet)));
  });
  // « × » de la liste, fond sombre, ou un choix fait. Le titre de la Légende et
  // celui de Santé appellent aussi closeSheet (voir bindPanelToggle dans panels.js).
  [dom.sidebarClose, dom.phoneVeil].forEach((el) => el.addEventListener("click", closeSheet));
  dom.sidebar.addEventListener("click", (e) => {
    if (isPhone() && e.target.closest(".sidebar-row")) closeSheet();
  });
  dom.healthBody.addEventListener("click", (e) => {
    if (isPhone() && e.target.closest(".health-item-chip")) closeSheet();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isPhone()) closeSheet();
  });

  /* ---- Recherche ---- */

  const isSearching = () => document.body.classList.contains("is-searching");

  function showSearchField(visible) {
    document.body.classList.toggle("is-searching", visible);
    dom.phoneSearchBtn.setAttribute("aria-expanded", String(visible));
  }

  // Ouvre la recherche (avec les résultats s'il y a déjà un mot), ou la ferme
  // et revient à la dernière table choisie.
  dom.phoneSearchBtn.addEventListener("click", () => {
    showSheet(null);
    if (isSearching()) {
      closeSearch();
      if (!state.focused) app.setFocus(lastTableId);
      return;
    }
    showSearchField(true);
    if (state.search.trim() !== "" && state.focusPositions) app.leaveFocusToResults();
    dom.search.focus();
  });

  function closeSearch() {
    showSearchField(false);
    app.clearSearch();
  }

  // Appelé quand une table est choisie : le champ de recherche se range, le mot
  // cherché est gardé.
  function noteFocus(id) {
    lastTableId = id;
    if (isPhone()) showSearchField(false);
  }

  /* ---- « Tout voir » ---- */

  dom.phoneAllBtn.addEventListener("click", () => {
    showSheet(null);
    closeSearch();
    dom.modeAllBtn.click();
    app.fitToView();
  });

  /* ---- Changement d'écran (téléphone tourné) ---- */

  function applyScreen() {
    document.body.classList.toggle("is-phone", isPhone());
  }

  // Refait la vue avec le rangement qui convient au nouvel écran.
  function refreshLayout() {
    const id = state.focused;
    if (state.editMode) return;
    if (state.focusPositions) {
      app.leaveFocus();
      app.fitToView();
      app.setFocus(id);
    } else if (state.searchView) {
      app.showSearchResults();
    } else if (isPhone() && !state.showAll) {
      showStartTable();
    } else {
      app.fitToView();
    }
  }

  phoneScreen.addEventListener("change", () => {
    showSheet(null);
    showSearchField(isPhone() && Boolean(state.searchView));
    applyScreen();
    refreshLayout();
  });

  // Seule la largeur compte : le clavier du téléphone change la hauteur.
  let lastWidth = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    if (isPhone()) refreshLayout();
  });

  document.body.classList.remove("has-sheet", "is-searching");
  applyScreen();

  Object.assign(app, { isPhone, showStartTable, noteFocus, closeSheet });
}
