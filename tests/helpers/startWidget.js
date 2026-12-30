import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { vi } from "vitest";

// Démarre le vrai widget (index.html et src/main.js) dans jsdom, le navigateur
// simulé des tests. jsdom ne calcule aucune mise en page : on lui donne une
// taille d'écran, et on remplace les quelques fonctions qu'il ne connaît pas.
const VIEWPORT = { width: 1100, height: 700 };
const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");

let screenListeners = [];
let currentViewport = null;

function fakeBrowserFeatures(viewport) {
  currentViewport = viewport;
  const sizeOf = (key) => ({
    configurable: true,
    get() {
      return this.id === "canvas-wrap" ? viewport[key] : 0;
    }
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", sizeOf("width"));
  Object.defineProperty(HTMLElement.prototype, "clientHeight", sizeOf("height"));
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.setPointerCapture = vi.fn();
  // viewport.isPhone : l'écran est un téléphone. Les autres questions (animations réduites) : oui.
  screenListeners = [];
  window.matchMedia = (query) => ({
    get matches() {
      return query.includes("pointer: coarse") ? Boolean(viewport.isPhone) : true;
    },
    addEventListener: (_, listener) => screenListeners.push(listener)
  });
  // Prévient quand la zone du schéma reçoit enfin une taille (voir resizeScreen).
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe() { screenListeners.push(this.callback); }
    disconnect() { screenListeners = screenListeners.filter((listener) => listener !== this.callback); }
  };
  globalThis.CSS = { escape: (text) => String(text).replace(/["\\]/g, "\\$&") };
}

// Change la taille ou le type d'écran, puis prévient le widget comme un navigateur.
export function resizeScreen(changes) {
  Object.assign(currentViewport, changes);
  if (changes.width) window.innerWidth = changes.width;
  window.dispatchEvent(new Event("resize"));
  [...screenListeners].forEach((listener) => listener());
}

export const byId = (id) => document.getElementById(id);
export const cards = () => [...document.querySelectorAll(".table-card")];
export const cardIds = () => cards().map((card) => card.dataset.id).sort();
export const cardOf = (id) => cards().find((card) => card.dataset.id === id);
export const visibleWires = () =>
  [...document.querySelectorAll("#wires .wire")].filter((wire) => !wire.classList.contains("is-hidden"));
export const isShown = (id) => byId(id).classList.contains("is-visible");

// Zoom, défilement et place des cartes : tout ce qui doit revenir « comme avant ».
export function view() {
  const wrap = byId("canvas-wrap");
  return {
    zoom: byId("zoom-level").textContent,
    scrollLeft: wrap.scrollLeft,
    scrollTop: wrap.scrollTop,
    positions: Object.fromEntries(cards().map((card) => [card.dataset.id, `${card.style.left} ${card.style.top}`]))
  };
}

export const click = (target) => target.dispatchEvent(new MouseEvent("click", { bubbles: true }));

export function type(input, text) {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

export const press = (target, key) => target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

// Cherche un mot et attend la courte pause avant l'affichage des résultats.
export function search(text) {
  type(byId("search"), text);
  vi.advanceTimersByTime(300);
}

const mouse = (name, target, x, y, options = {}) =>
  target.dispatchEvent(new MouseEvent(name, { bubbles: true, clientX: x, clientY: y, button: 0, ...options }));

// Appuie sur un élément, bouge de (dx, dy), relâche. Sans mouvement : un simple clic.
export function dragWithMouse(target, dx, dy, dropTarget = target, options = {}) {
  mouse("mousedown", target, 200, 200, options);
  if (dx || dy) mouse("mousemove", window, 200 + dx, 200 + dy, options);
  mouse("mouseup", dropTarget, 200 + dx, 200 + dy, options);
}

export function dragWithPointer(target, dx, dy) {
  // jsdom ne connaît pas PointerEvent : un MouseEvent avec un pointerId suffit.
  const send = (name, x, y, buttons) => {
    const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons, clientX: x, clientY: y });
    event.pointerId = 1;
    target.dispatchEvent(event);
  };
  send("pointerdown", 300, 300, 1);
  if (dx || dy) send("pointermove", 300 + dx, 300 + dy, 1);
  send("pointerup", 300 + dx, 300 + dy, 0);
}

// Titre d'une table : un clic la choisit (mousedown puis mouseup sans bouger).
export const clickTitle = (id, options) => dragWithMouse(cardOf(id).querySelector(".card-header"), 0, 0, undefined, options);

// Mode édition : ajoute une table au brouillon.
export function stageTable(name) {
  click(byId("new-table-btn"));
  const input = document.querySelector(".draft-name-input");
  type(input, name);
  press(input, "Enter");
}

// Mode édition : ajoute un champ au brouillon d'une table.
export function stageField(tableId, name) {
  click(cardOf(tableId).querySelector(".add-field-row"));
  const input = document.querySelector(".is-draft-field .draft-field-name");
  type(input, name);
  press(input, "Enter");
}

// Laisse se terminer toutes les attentes (chargement, faux Grist).
export const settle = () => vi.advanceTimersByTimeAsync(50);

async function boot(viewport) {
  vi.useFakeTimers();
  vi.resetModules();
  fakeBrowserFeatures({ ...VIEWPORT, ...viewport });
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("<script src"));
  await import("../../src/main.js");
  await settle();
}

// Hors de Grist : la bibliothèque de démonstration.
export async function startDemo(viewport) {
  vi.doUnmock("../../src/data/resolveSource.js");
  vi.doUnmock("../../src/data/gristOrigin.js");
  vi.doUnmock("../../src/data/loadGristPluginApi.js");
  await boot(viewport);
}

// Dans un faux document Grist. `tableNames` : une table = une colonne « Nom ».
// Renvoie les actions reçues et de quoi provoquer une panne.
export async function startInGrist(tableNames = ["Livres"], { viewport, links = [] } = {}) {
  const tables = tableNames.map((tableId, i) => ({ id: i + 1, tableId, summarySourceTable: 0 }));
  const columns = tables.map((t) => ({
    id: t.id, parentId: t.id, parentPos: 1, colId: "Nom", label: "Nom", type: "Text", isFormula: false, formula: ""
  }));
  // links : [["Exemplaires", "Livres"], …] ajoute une Référence de l'une vers l'autre.
  links.forEach(([from, to]) => {
    const parentId = tableNames.indexOf(from) + 1;
    const id = columns.length + 1;
    columns.push({ id, parentId, parentPos: id, colId: to, label: to, type: `Ref:${to}`, isFormula: false, formula: "" });
  });
  const grist = { actions: [], failReads: false, tables, columns };
  const toColumns = (rows) => {
    const result = { id: [] };
    rows.forEach((row, i) => Object.entries(row).forEach(([key, value]) => ((result[key] ||= [])[i] = value)));
    return result;
  };
  window.grist = {
    ready: vi.fn(),
    docApi: {
      async fetchTable(name) {
        if (grist.failReads) throw new Error("coupure réseau");
        if (name === "_grist_Tables") return toColumns(tables);
        if (name === "_grist_Tables_column") return toColumns(columns);
        return { id: [] };
      },
      async applyUserActions(actions) {
        grist.actions.push(...actions);
        actions.forEach(([kind, tableId, colId, info]) => {
          // Comme le vrai Grist : un espace n'est pas permis dans le nom d'une table.
          if (kind === "AddTable") {
            tables.push({ id: tables.length + 1, tableId: tableId.replaceAll(" ", "_"), summarySourceTable: 0 });
          }
          if (kind === "AddColumn") {
            const parentId = tables.find((t) => t.tableId === tableId).id;
            const id = columns.length + 1;
            columns.push({ id, parentId, parentPos: id, colId: colId || info.label, isFormula: false, formula: "", ...info });
          }
        });
        grist.onActions?.();
      }
    }
  };
  vi.doMock("../../src/data/resolveSource.js", () => ({ isInIframe: () => true, withTimeout: (promise) => promise }));
  vi.doMock("../../src/data/gristOrigin.js", () => ({ detectParentOrigin: () => "https://grist-un.example.com" }));
  vi.doMock("../../src/data/loadGristPluginApi.js", () => ({ loadGristPluginApi: async () => {} }));
  await boot(viewport);
  return grist;
}
