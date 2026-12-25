// Boîte de confirmation générique du mode édition : la seule porte d'entrée
// vers une écriture réelle dans Grist. Générique : le message et l'action à
// confirmer sont fournis par l'appelant. Avant une écriture, le message doit
// être un résumé lisible de ce qui va être créé, pas juste « confirmer ? ».
export function showConfirmDialog(dom, { message, confirmLabel = "Créer", onConfirm, onCancel }) {
  // Déjà ouverte : un second appui ne doit pas brancher les boutons deux fois.
  if (dom.confirmDialog.classList.contains("is-visible")) return;
  // Élément qui avait le focus : on le lui rendra à la fermeture.
  const opener = document.activeElement;

  dom.confirmMessage.textContent = message;
  dom.confirmConfirmBtn.textContent = confirmLabel;
  dom.confirmDialog.classList.add("is-visible");
  // Focus sur la fenêtre, pas sur « Valider » : une touche Entrée restée
  // enfoncée validerait toute seule.
  dom.confirmDialog.tabIndex = -1;
  dom.confirmDialog.focus();

  function cleanup() {
    dom.confirmDialog.classList.remove("is-visible");
    if (opener) opener.focus();
    dom.confirmConfirmBtn.removeEventListener("click", handleConfirm);
    dom.confirmCancelBtn.removeEventListener("click", handleCancel);
    dom.confirmDialog.removeEventListener("click", handleOverlayClick);
  }
  function handleConfirm() {
    cleanup();
    onConfirm();
  }
  function handleCancel() {
    cleanup();
    if (onCancel) onCancel();
  }
  function handleOverlayClick(e) {
    if (e.target === dom.confirmDialog) handleCancel();
  }

  dom.confirmConfirmBtn.addEventListener("click", handleConfirm);
  dom.confirmCancelBtn.addEventListener("click", handleCancel);
  dom.confirmDialog.addEventListener("click", handleOverlayClick);
}
