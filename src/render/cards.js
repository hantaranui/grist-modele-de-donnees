import { icon } from "../icons.js";
import { GROUP_COLORS, STAR_SIZES } from "../constants.js";
import { escapeHtml } from "../escapeHtml.js";

export function fieldRowHTML(tableId, field, idx) {
  const isRef = field.type === "ref" || field.type === "reflist";
  const classes = ["field-row"];
  if (isRef) classes.push("is-ref");
  if (field.brokenRef) classes.push("is-broken-ref");
  if (field.isStaged) classes.push("is-staged");
  const safeName = escapeHtml(field.name);
  const safeRef = escapeHtml(field.ref);
  const refHTML = field.brokenRef
    ? `<span class="fref-broken" title="Référence cassée : la table « ${safeRef} » n'existe plus">⚠ ${safeRef}</span>`
    : isRef
      ? `<span class="fref-target" data-jump="${safeRef}">→ ${safeRef}</span>`
      : "";
  const removeBtn = field.isStaged
    ? `<button type="button" class="staged-remove staged-remove-field" title="Retirer ce champ du brouillon">×</button>`
    : "";
  return `<div class="${classes.join(" ")}" data-table="${escapeHtml(tableId)}" data-field="${safeName}" data-idx="${idx}">
      ${icon(field.type)}
      <span class="fname${field.description ? " has-desc" : ""}">${safeName}</span>
      ${field.formula ? '<span class="ftag">ƒx</span>' : ""}
      ${refHTML}
      ${removeBtn}
    </div>`;
}

// Texte de la dernière ligne d'une carte résumée (champs masqués).
// - Des champs sont gardés : « + n autres champs » (ou « + 1 autre champ »).
// - Aucun champ gardé : « n champs » (ou « 1 champ »), n étant le total.
export function summaryRowText(table) {
  const hidden = table.hiddenFieldCount;
  if (table.fields.length === 0) return `${hidden} champ${hidden > 1 ? "s" : ""}`;
  return hidden > 1 ? `+ ${hidden} autres champs` : "+ 1 autre champ";
}

// Dernière ligne d'une carte résumée : un vrai bouton (Tab, Entrée, Espace).
// En focus, cliquer dessus déplie la table sur place (le focus ne change pas).
// Pendant une recherche, cliquer dessus ouvre le focus de la table.
// Son nom accessible commence par le texte visible : « + 9 autres champs, table X ».
// aria-expanded="false" : la table est repliée.
// Ce n'est volontairement pas un « field-row » : elle n'a ni infobulle ni survol de liaison.
function summaryRowHTML(table) {
  if (!(table.hiddenFieldCount > 0)) return "";
  const safeId = escapeHtml(table.id);
  const visibleText = escapeHtml(summaryRowText(table));
  return `<button type="button" class="summary-row" data-table="${safeId}" aria-expanded="false" aria-label="${visibleText}, table ${safeId}">${visibleText}</button>`;
}

// Pictogramme « réduire » (chevron vers le haut), dans le même style que les
// icônes de src/icons.js : viewBox 20x20, traits arrondis, couleur du texte.
const COLLAPSE_ICON =
  '<svg class="ficon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12.5l5-5 5 5"/></svg>';

// Bouton de l'en-tête d'une table dépliée : il la réduit de nouveau.
// Texte visible = « Réduire » (info-bulle) ; le nom accessible le contient.
function collapseBtnHTML(table) {
  if (!table.isExpanded) return "";
  const safeId = escapeHtml(table.id);
  return `<button type="button" class="collapse-btn" data-table="${safeId}" aria-expanded="true" title="Réduire" aria-label="Réduire la table ${safeId}">${COLLAPSE_ICON}</button>`;
}

function cardHTML(table, isOrphan, editMode) {
  const safeId = escapeHtml(table.id);
  // Carte résumée : l'en-tête annonce le nombre total de champs d'origine.
  const fieldTotal = table.totalFieldCount ?? table.fields.length;
  const linkHandle = editMode
    ? `<button type="button" class="link-handle" title="Tracer une liaison vers une autre table">🔗</button>`
    : "";
  const removeTableBtn = table.isStaged
    ? `<button type="button" class="staged-remove staged-remove-table" title="Retirer cette table du brouillon">×</button>`
    : "";
  return `
    <div class="card-header">
      <span class="dot" aria-hidden="true"></span>
      <span class="tname${table.description ? " has-desc" : ""}">${safeId}</span>
      ${isOrphan ? '<span class="otag" title="Aucune liaison entrante ni sortante">Isolée</span>' : ""}
      <span class="fcount">${fieldTotal}</span>
      ${collapseBtnHTML(table)}
      ${linkHandle}
      ${removeTableBtn}
    </div>
    <div class="card-body">
      ${table.fields.map((f, i) => fieldRowHTML(table.id, f, i)).join("")}
      ${summaryRowHTML(table)}
      ${editMode ? `<div class="field-row add-field-row" data-table="${safeId}"><span class="add-field-icon">+</span><span>Ajouter un champ</span></div>` : ""}
    </div>`;
}

// editMode : n'affiche la ligne "Ajouter un champ" et la poignée de liaison
// que sous ce mode : en navigation normale, rien de cliquable ne doit pouvoir
// mener à une écriture dans Grist. table.isStaged (sur la vue fusionnée
// réel+brouillon, voir data/displayModel.js) ajoute le style pointillé et un
// bouton de retrait, sans changer le reste du rendu.
// linkCounts (facultatif) : Map identifiant de table -> nombre de liaisons. Il
// donne la taille de l'étoile. Une table absente de la Map compte 0 liaison.
export function renderCards(
  canvasContent,
  tables,
  positions,
  orphanIds = new Set(),
  editMode = false,
  linkCounts = new Map()
) {
  canvasContent.querySelectorAll(".table-card").forEach((el) => el.remove());
  tables.forEach((t) => {
    const pos = positions[t.id];
    const card = document.createElement("div");
    card.className = t.isStaged ? "table-card is-staged" : "table-card";
    card.dataset.id = t.id;
    card.style.left = `${pos.x}px`;
    card.style.top = `${pos.y}px`;
    // Groupe inconnu : l'étoile prend la couleur du texte.
    card.style.setProperty("--group-color", GROUP_COLORS[t.group] || "var(--text)");
    // Math.min : au-delà de la dernière taille (4 liaisons et plus), on y reste.
    const starIndex = Math.min(linkCounts.get(t.id) || 0, STAR_SIZES.length - 1);
    card.style.setProperty("--star-size", `${STAR_SIZES[starIndex]}px`);
    card.innerHTML = cardHTML(t, orphanIds.has(t.id), editMode);
    canvasContent.appendChild(card);
  });
}

// callbacks: { onCardMoved(tableId), onCardToggled(tableId), onFieldHover(row, event),
//              onFieldMove(event), onFieldLeave(), onRefEnter(row), onRefLeave(),
//              onRefJump(targetTableId), onTableHover(tableId, event), onTableMove(event),
//              onTableLeave(), onAddField(tableId, rowEl), onRemoveStagedTable(tableId),
//              onRemoveStagedField(tableId, fieldName), onLinkDragStart(tableId, clientX, clientY),
//              onSummaryExpand(tableId), onSummaryCollapse(tableId) }
// getZoom: () => number courant du zoom, pour convertir un déplacement de
// souris (pixels écran) en déplacement dans l'espace non zoomé du canvas.
// getPositions: () => objet des positions réellement affichées à cet instant
// (positions normales, du focus ou des résultats de recherche). On demande
// l'objet au moment du déplacement, et non à l'affichage, pour ne jamais garder
// un objet périmé (après « Réinitialiser », un changement de focus ou une recherche).
// Un objet de positions est aussi accepté (ancien appel).
export function attachCardBehaviors(canvasContent, getPositions, callbacks, getZoom = () => 1) {
  const currentPositions = typeof getPositions === "function" ? getPositions : () => getPositions;

  canvasContent.querySelectorAll(".table-card").forEach((card) => {
    const header = card.querySelector(".card-header");
    let moved = false;
    let startX, startY, origX, origY;
    // Objet des positions utilisé au mousedown : si le focus se ferme pendant
    // que la carte est tenue, les positions affichées changent d'objet et le
    // mouvement ne doit plus rien écrire.
    let heldPositions = null;

    // Pendant un glissement seulement : les écouteurs sont ajoutés au
    // mousedown et retirés au relâchement (rien ne s'accumule sur window).
    function onWindowMove(e) {
      if (currentPositions() !== heldPositions) return; // positions changées : on s'arrête
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      if (!moved) return;
      const zoom = getZoom() || 1;
      const pos = heldPositions[card.dataset.id];
      if (!pos) return;
      pos.x = Math.max(0, origX + dx / zoom);
      pos.y = Math.max(0, origY + dy / zoom);
      card.style.left = `${pos.x}px`;
      card.style.top = `${pos.y}px`;
      callbacks.onCardMoved(card.dataset.id);
    }

    function onWindowUp() {
      window.removeEventListener("mousemove", onWindowMove);
      window.removeEventListener("mouseup", onWindowUp);
      card.classList.remove("is-dragging");
      // Pas de bascule du focus si les positions affichées ont changé pendant
      // que la carte était tenue (le focus s'est fermé entre-temps).
      if (!moved && currentPositions() === heldPositions) callbacks.onCardToggled(card.dataset.id);
    }

    header.addEventListener("mousedown", (e) => {
      // Clic gauche seulement (sur Mac, Ctrl + clic est un clic droit).
      if (e.button !== 0 || e.ctrlKey) return;
      heldPositions = currentPositions();
      const pos = heldPositions[card.dataset.id];
      if (!pos) return;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      origX = pos.x;
      origY = pos.y;
      card.classList.add("is-dragging");
      window.addEventListener("mousemove", onWindowMove);
      window.addEventListener("mouseup", onWindowUp);
      e.preventDefault();
    });

    header.addEventListener("mouseenter", () => callbacks.onTableHover(card.dataset.id));
    header.addEventListener("mousemove", (e) => callbacks.onTableMove(e));
    header.addEventListener("mouseleave", () => callbacks.onTableLeave());

    const linkHandle = card.querySelector(".link-handle");
    if (linkHandle) {
      linkHandle.addEventListener("mousedown", (e) => {
        // Clic gauche seulement, comme pour l'en-tête.
        if (e.button !== 0 || e.ctrlKey) return;
        e.stopPropagation();
        e.preventDefault();
        callbacks.onLinkDragStart(card.dataset.id, e.clientX, e.clientY);
      });
    }

    const removeTableBtn = card.querySelector(".staged-remove-table");
    if (removeTableBtn) {
      removeTableBtn.addEventListener("mousedown", (e) => e.stopPropagation());
      removeTableBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        callbacks.onRemoveStagedTable(card.dataset.id);
      });
    }

    // Ligne « + n autres champs » : le clic (ou Entrée / Espace, qui déclenchent
    // aussi « click » sur un bouton) déplie la table sur place en focus, ou ouvre
    // le focus de la table pendant une recherche (choix fait dans app/display.js).
    // Le bouton est hors de l'en-tête : la carte ne se déplace pas.
    const summaryRow = card.querySelector(".summary-row");
    if (summaryRow) {
      summaryRow.addEventListener("click", (e) => {
        e.stopPropagation();
        callbacks.onSummaryExpand(card.dataset.id);
      });
    }

    // Bouton « Réduire » de l'en-tête (tables dépliées seulement). Le mousedown
    // est arrêté pour que l'en-tête ne démarre ni déplacement ni changement de focus.
    const collapseBtn = card.querySelector(".collapse-btn");
    if (collapseBtn) {
      collapseBtn.addEventListener("mousedown", (e) => e.stopPropagation());
      collapseBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        callbacks.onSummaryCollapse(card.dataset.id);
      });
    }

    const addFieldRow = card.querySelector(".add-field-row");
    if (addFieldRow) {
      addFieldRow.addEventListener("click", (e) => {
        e.stopPropagation();
        callbacks.onAddField(card.dataset.id, addFieldRow);
      });
    }

    card.querySelectorAll(".field-row:not(.add-field-row)").forEach((row) => {
      row.addEventListener("mouseenter", (e) => callbacks.onFieldHover(row, e));
      row.addEventListener("mousemove", (e) => callbacks.onFieldMove(e));
      row.addEventListener("mouseleave", () => callbacks.onFieldLeave());

      const removeFieldBtn = row.querySelector(".staged-remove-field");
      if (removeFieldBtn) {
        removeFieldBtn.addEventListener("mousedown", (e) => e.stopPropagation());
        removeFieldBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          callbacks.onRemoveStagedField(card.dataset.id, row.dataset.field);
        });
      }

      if (row.classList.contains("is-ref")) {
        row.addEventListener("mouseenter", () => callbacks.onRefEnter(row));
        row.addEventListener("mouseleave", () => callbacks.onRefLeave());
        const jump = row.querySelector(".fref-target");
        if (jump) {
          jump.addEventListener("click", (e) => {
            e.stopPropagation();
            callbacks.onRefJump(jump.dataset.jump);
          });
        }
      }
    });
  });
}
