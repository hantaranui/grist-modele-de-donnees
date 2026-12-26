// Petit message temporaire en bas de l'écran. Renvoie la fonction qui l'affiche.
export function createToast(toastEl) {
  let timer = null;
  return function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(timer);
    timer = setTimeout(() => toastEl.classList.remove("is-visible"), 6000);
  };
}
