import { isDrag, panScroll } from "../pan.js";

// Déplacer le schéma en tirant le fond ou les lignes d'une table.
export function setupPanDrag(app) {
  const { dom, tooltip } = app;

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
    if (onBackground && !cancelled && !wasDrag) app.setFocus(null);
  }
  dom.canvasWrap.addEventListener("pointerup", (e) => endPan(e, false));
  dom.canvasWrap.addEventListener("pointercancel", (e) => endPan(e, true));
}
