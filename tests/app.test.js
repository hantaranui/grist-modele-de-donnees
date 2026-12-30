import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  startDemo, startInGrist, settle, byId, cards, cardIds, cardOf, visibleWires, isShown, view,
  click, type, press, search, dragWithMouse, dragWithPointer, clickTitle, stageTable, stageField, resizeScreen
} from "./helpers/startWidget.js";

// Tests des gestes : ils démarrent le vrai widget et vérifient ce que voit la
// personne. Seule exception : pour simuler Grist, tests/helpers/startWidget.js
// remplace trois fichiers de src/data/, donc par leur chemin.
const ALL_TABLES = 9;
const PHONE = { width: 390, height: 530, isPhone: true };
const healthCounts = () => [...document.querySelectorAll("#health-body .health-count")].map((el) => Number(el.textContent));
const row = (tableId, field) => cardOf(tableId).querySelector(`[data-field="${field}"]`);

afterEach(() => {
  vi.useRealTimers();
  delete window.grist;
});

describe("ouverture hors de Grist", () => {
  beforeEach(() => startDemo());

  it("affiche toutes les tables, les compteurs et la bande de démonstration", () => {
    expect(cards()).toHaveLength(ALL_TABLES);
    expect(byId("stat-tables").textContent).toBe("9");
    expect(byId("stat-fields").textContent).toBe("48");
    expect(byId("stat-links").textContent).toBe("7");
    expect(byId("demo-banner").hidden).toBe(false);
    expect(isShown("empty-state")).toBe(false);
  });

  it("« Mode focus » masque les liaisons, « Toutes les liaisons » les montre et l'annonce", () => {
    expect(visibleWires()).toHaveLength(0);
    click(byId("mode-all"));
    expect(visibleWires()).toHaveLength(7);
    expect(byId("mode-all").getAttribute("aria-pressed")).toBe("true");
    expect(byId("mode-focus").getAttribute("aria-pressed")).toBe("false");
    expect(byId("download-pdf").disabled).toBe(false);
    click(byId("mode-focus"));
    expect(visibleWires()).toHaveLength(0);
    expect(byId("download-pdf").disabled).toBe(true);
  });
});

describe("mode focus", () => {
  beforeEach(() => startDemo());

  it("cliquer sur un titre montre la table et ses tables liées, quitter rend la vue d'avant", () => {
    const before = view();
    clickTitle("Livres");
    expect(isShown("focus-banner")).toBe(true);
    expect(byId("focus-name").textContent).toBe("Livres");
    expect(cardIds()).toEqual(["Adherents", "Exemplaires", "Livres"]);
    click(byId("focus-clear"));
    expect(isShown("focus-banner")).toBe(false);
    expect(view()).toEqual(before);
  });

  it("passer d'un focus à un autre garde la vue d'avant le premier", () => {
    const before = view();
    clickTitle("Livres");
    clickTitle("Exemplaires");
    expect(byId("focus-name").textContent).toBe("Exemplaires");
    click(byId("focus-clear"));
    expect(view()).toEqual(before);
  });

  it("cliquer sur une référence ouvre la table visée", () => {
    click(row("Exemplaires", "Livre").querySelector(".fref-target"));
    expect(byId("focus-name").textContent).toBe("Livres");
  });

  it("une ligne de « Santé du modèle » ouvre la table concernée", () => {
    const chip = document.querySelector("#health-body .health-item-chip");
    click(chip);
    expect(byId("focus-name").textContent).toBe(chip.querySelector(".chip-table").textContent);
  });

  it("« Toutes les liaisons » quitte le focus", () => {
    clickTitle("Livres");
    click(byId("mode-all"));
    expect(cards()).toHaveLength(ALL_TABLES);
    expect(visibleWires()).toHaveLength(7);
  });

  it("un clic droit ou Ctrl + clic sur un titre ne fait rien", () => {
    clickTitle("Livres", { button: 2 });
    clickTitle("Livres", { ctrlKey: true });
    expect(isShown("focus-banner")).toBe(false);
  });

  it("petit écran : les tables liées sont résumées, « + n » déplie puis « Réduire » replie", async () => {
    await startDemo({ width: 420, height: 300 });
    clickTitle("Exemplaires");
    const summary = cardOf("Livres").querySelector(".summary-row");
    const count = () => cardOf("Livres").querySelectorAll(".field-row").length;
    const reduced = count();
    click(summary);
    expect(count()).toBeGreaterThan(reduced);
    click(cardOf("Livres").querySelector(".collapse-btn"));
    expect(count()).toBe(reduced);
  });
});

describe("recherche", () => {
  beforeEach(() => startDemo());

  it("rassemble les tables trouvées, puis effacer rend la vue d'avant", () => {
    const before = view();
    search("titre");
    expect(cardIds()).toEqual(["Livres", "Rayon_Cuisine", "Rayon_Histoire", "Rayon_Jeunesse"]);
    expect(row("Livres", "Titre").classList.contains("is-match")).toBe(true);
    search("");
    expect(view()).toEqual(before);
  });

  it("sans résultat : toutes les tables, estompées, sans bouger la vue", () => {
    const before = view();
    search("introuvable");
    expect(cards().every((card) => card.style.opacity === "0.28")).toBe(true);
    expect(view()).toEqual(before);
  });

  it("choisir une table trouvée ouvre son focus, le quitter revient aux résultats", () => {
    const before = view();
    search("titre");
    clickTitle("Livres");
    expect(cardIds()).toEqual(["Adherents", "Exemplaires", "Livres"]);
    click(byId("focus-clear"));
    expect(cards()).toHaveLength(4);
    search("");
    expect(view()).toEqual(before);
  });

  it("effacer la recherche pendant le focus d'un résultat : le quitter rend la vue d'avant la recherche", () => {
    const before = view();
    search("titre");
    clickTitle("Livres");
    search("");
    expect(byId("focus-name").textContent).toBe("Livres");
    click(byId("focus-clear"));
    expect(view()).toEqual(before);
  });

  it("chercher pendant un focus le quitte", () => {
    clickTitle("Livres");
    search("titre");
    expect(isShown("focus-banner")).toBe(false);
    expect(cards()).toHaveLength(4);
  });

  it("cliquer très vite sur une table, puis quitter le focus : les résultats sont rassemblés", () => {
    type(byId("search"), "titre");
    clickTitle("Livres");
    vi.advanceTimersByTime(300);
    click(byId("focus-clear"));
    expect(cards()).toHaveLength(4);
  });

  it("en mode édition elle estompe seulement ; quitter ce mode rassemble les résultats", () => {
    click(byId("edit-mode-toggle"));
    search("titre");
    expect(cards()).toHaveLength(ALL_TABLES);
    expect(cardOf("Parametres").style.opacity).toBe("0.28");
    click(byId("edit-mode-toggle"));
    expect(cards()).toHaveLength(4);
  });
});

describe("déplacement et zoom", () => {
  beforeEach(() => startDemo());

  it("tirer le fond ou une ligne de table déplace la vue", () => {
    const wrap = byId("canvas-wrap");
    wrap.scrollLeft = 500;
    wrap.scrollTop = 400;
    dragWithPointer(wrap, -30, -20);
    expect([wrap.scrollLeft, wrap.scrollTop]).toEqual([530, 420]);
    dragWithPointer(row("Livres", "Titre"), 30, 20);
    expect([wrap.scrollLeft, wrap.scrollTop]).toEqual([500, 400]);
  });

  it("en focus, un simple clic sur le fond le quitte, pas un clic sur une ligne ni un glissement", () => {
    clickTitle("Livres");
    dragWithPointer(row("Livres", "Titre"), 0, 0);
    dragWithPointer(byId("canvas-wrap"), 40, 0);
    expect(isShown("focus-banner")).toBe(true);
    dragWithPointer(byId("canvas-wrap"), 0, 0);
    expect(isShown("focus-banner")).toBe(false);
  });

  it("tirer un titre déplace cette table seule ; « Réinitialiser » remet tout et vide la recherche", () => {
    const before = view().positions;
    dragWithMouse(cardOf("Livres").querySelector(".card-header"), 80, 60);
    const after = view().positions;
    expect(after.Livres).not.toBe(before.Livres);
    expect({ ...after, Livres: "" }).toEqual({ ...before, Livres: "" });
    search("titre");
    click(byId("reset-layout"));
    expect(byId("search").value).toBe("");
    expect(view().positions).toEqual(before);
    expect(visibleWires()).toHaveLength(0);
  });

  it("« Réinitialiser » éteint « Toutes les liaisons » et rend la vue de départ", () => {
    const start = view();
    click(byId("mode-all"));
    click(byId("zoom-in"));
    click(byId("reset-layout"));
    expect(view()).toEqual(start);
    expect(visibleWires()).toHaveLength(0);
    expect(byId("mode-all").getAttribute("aria-pressed")).toBe("false");
    expect(byId("mode-focus").getAttribute("aria-pressed")).toBe("true");
    expect(byId("download-pdf").disabled).toBe(true);
  });

  it("les boutons et Ctrl + molette changent le zoom, la molette seule non", () => {
    click(byId("zoom-level"));
    expect(view().zoom).toBe("100%");
    byId("canvas-wrap").dispatchEvent(new WheelEvent("wheel", { deltaY: -50, cancelable: true }));
    expect(view().zoom).toBe("100%");
    byId("canvas-wrap").dispatchEvent(new WheelEvent("wheel", { deltaY: -50, ctrlKey: true, cancelable: true }));
    expect(parseInt(view().zoom, 10)).toBeGreaterThan(100);
    click(byId("zoom-level"));
    click(byId("zoom-out"));
    expect(parseInt(view().zoom, 10)).toBeLessThan(100);
  });
});

describe("mode édition, hors de Grist", () => {
  beforeEach(async () => {
    await startDemo();
    click(byId("edit-mode-toggle"));
  });

  it("table et champ en brouillon, puis « Tout annuler » les retire", () => {
    stageTable("Auteurs");
    stageField("Auteurs", "Prenom");
    expect(cards()).toHaveLength(ALL_TABLES + 1);
    expect(byId("staging-count").textContent).toBe("1 table, 1 champ en attente");
    click(byId("mode-all")); // pas de PDF tant qu'un brouillon est en attente
    expect(byId("download-pdf").disabled).toBe(true);
    click(byId("discard-staging-btn"));
    expect(byId("download-pdf").disabled).toBe(false);
    expect(cards()).toHaveLength(ALL_TABLES);
    expect(byId("commit-schema-btn").hidden).toBe(true);
  });

  it("refuse un nom de table déjà pris, Échap ferme le formulaire", () => {
    stageTable("Livres");
    expect(document.querySelector(".draft-error").hidden).toBe(false);
    press(document.querySelector(".draft-name-input"), "Escape");
    expect(document.querySelector(".is-draft")).toBeNull();
    expect(byId("new-table-btn").disabled).toBe(false);
  });

  it("un formulaire ouvert se ferme quand on retire un brouillon : on peut de nouveau ajouter", () => {
    stageTable("Auteurs");
    click(byId("new-table-btn"));
    click(cardOf("Auteurs").querySelector(".staged-remove-table"));
    expect(document.querySelector(".is-draft")).toBeNull();
    expect(byId("new-table-btn").disabled).toBe(false);
    stageTable("Editeurs");
    click(cardOf("Editeurs").querySelector(".add-field-row"));
    click(byId("discard-staging-btn"));
    stageTable("Auteurs");
    expect(byId("staging-count").textContent).toBe("1 table en attente");
  });

  it("chercher et « Réinitialiser » marchent avec le formulaire « Nouvelle table » ouvert", () => {
    click(byId("new-table-btn"));
    search("titre");
    click(byId("reset-layout"));
    expect(byId("search").value).toBe("");
    expect(document.querySelector(".is-draft")).not.toBeNull();
  });

  it("supprimer la table brouillon choisie retire le badge de focus", () => {
    stageTable("Auteurs");
    clickTitle("Auteurs");
    expect(isShown("focus-banner")).toBe(true);
    click(cardOf("Auteurs").querySelector(".staged-remove-table"));
    expect(isShown("focus-banner")).toBe(false);
  });

  it("tracer une liaison puis valider : compteurs et « Santé du modèle » suivent", () => {
    const before = healthCounts();
    dragWithMouse(cardOf("Parametres").querySelector(".link-handle"), 50, 50, cardOf("Livres"));
    expect(isShown("link-draft-dialog")).toBe(true);
    click(byId("link-draft-confirm"));
    expect(byId("staging-count").textContent).toBe("1 liaison en attente");
    click(byId("commit-schema-btn"));
    click(byId("confirm-confirm"));
    expect(byId("stat-links").textContent).toBe("8");
    expect(healthCounts()[2]).toBe(before[2] + 1);
  });

  it("une liaison avec une colonne à afficher n'est pas signalée dans « Santé du modèle »", () => {
    const before = healthCounts();
    dragWithMouse(cardOf("Parametres").querySelector(".link-handle"), 50, 50, cardOf("Livres"));
    byId("link-draft-display-col").value = "Titre";
    click(byId("link-draft-confirm"));
    click(byId("commit-schema-btn"));
    click(byId("confirm-confirm"));
    expect(healthCounts()).toEqual(before);
  });
});

describe("dans un document Grist", () => {
  it("n'affiche pas la bande de démonstration et n'écrit rien à l'ouverture", async () => {
    const grist = await startInGrist(["Livres", "Exemplaires"]);
    expect(cardIds()).toEqual(["Exemplaires", "Livres"]);
    expect(byId("demo-banner").hidden).toBe(true);
    expect(grist.actions).toEqual([]);
  });

  it("deux appuis sur « Valider le schéma » : une seule fenêtre et un seul envoi", async () => {
    const grist = await startInGrist();
    click(byId("edit-mode-toggle"));
    stageTable("Auteurs");
    stageField("Auteurs", "Prenom");
    click(byId("commit-schema-btn"));
    click(byId("commit-schema-btn"));
    expect(grist.actions).toEqual([]); // rien avant la confirmation
    click(byId("confirm-confirm"));
    await settle();
    expect(grist.actions.filter(([kind]) => kind === "AddTable")).toHaveLength(1);
    expect(grist.actions.filter(([kind]) => kind === "AddColumn")).toHaveLength(1);
    expect(cardIds()).toEqual(["Auteurs", "Livres"]);
    expect(byId("toast").textContent).toContain("Schéma validé");
    expect(byId("commit-schema-btn").hidden).toBe(true);
  });

  it("« Annuler » n'écrit rien et garde le brouillon", async () => {
    const grist = await startInGrist();
    click(byId("edit-mode-toggle"));
    stageTable("Auteurs");
    click(byId("commit-schema-btn"));
    click(byId("confirm-cancel"));
    await settle();
    expect(grist.actions).toEqual([]);
    expect(byId("staging-count").textContent).toBe("1 table en attente");
  });

  it("si la relecture échoue, le message dit que les tables existent", async () => {
    const grist = await startInGrist();
    grist.onActions = () => (grist.failReads = true);
    click(byId("edit-mode-toggle"));
    stageTable("Auteurs");
    click(byId("commit-schema-btn"));
    click(byId("confirm-confirm"));
    await settle();
    expect(byId("toast").textContent).toContain("Les tables ont été créées");
    expect(byId("commit-schema-btn").disabled).toBe(false);
  });

  it("pendant l'envoi, le brouillon ne peut plus changer ; ensuite tout redevient actif", async () => {
    await startInGrist();
    click(byId("edit-mode-toggle"));
    stageTable("Auteurs");
    click(byId("commit-schema-btn"));
    click(byId("confirm-confirm"));
    const areas = ["canvas-wrap", "edit-mode-banner"].map(byId);
    expect(areas.every((el) => el.hasAttribute("inert"))).toBe(true);
    await settle();
    expect(areas.some((el) => el.hasAttribute("inert"))).toBe(false);
  });

  it("si Grist change le nom d'une table créée, ses champs visent le vrai nom", async () => {
    const grist = await startInGrist();
    click(byId("edit-mode-toggle"));
    stageTable("Mes auteurs");
    stageField("Mes auteurs", "Prenom");
    click(byId("commit-schema-btn"));
    click(byId("confirm-confirm"));
    await settle();
    expect(grist.actions.find(([kind]) => kind === "AddColumn")[1]).toBe("Mes_auteurs");
    expect(byId("toast").textContent).toContain("Schéma validé");
  });

  // Prépare un brouillon, puis fait refuser par Grist l'ajout des colonnes.
  async function submitWithColumnFailure(prepareDraft) {
    await startInGrist();
    const { docApi } = window.grist;
    const accept = docApi.applyUserActions;
    docApi.applyUserActions = async (actions) => {
      if (actions[0][0] === "AddColumn") throw new Error("refusé");
      return accept(actions);
    };
    click(byId("edit-mode-toggle"));
    prepareDraft();
    click(byId("commit-schema-btn"));
    click(byId("confirm-confirm"));
    await settle();
    return byId("toast").textContent;
  }

  it("si l'ajout des colonnes échoue, le message ne parle de tables que s'il y en a de nouvelles", async () => {
    const withTable = await submitWithColumnFailure(() => {
      stageTable("Auteurs");
      stageField("Auteurs", "Prenom");
    });
    expect(withTable).toContain("Les tables ont été créées, mais l'ajout des colonnes a échoué");
    expect(byId("staging-count").textContent).toBe("1 champ en attente");

    const withoutTable = await submitWithColumnFailure(() => stageField("Livres", "Resume"));
    expect(withoutTable).toContain("L'ajout des colonnes a échoué");
    expect(withoutTable).not.toContain("tables ont été créées");
  });

  it("si seule la dernière relecture échoue, le message dit que le schéma est créé", async () => {
    const grist = await startInGrist();
    grist.onActions = () => (grist.failReads = true);
    click(byId("edit-mode-toggle"));
    stageField("Livres", "Resume");
    click(byId("commit-schema-btn"));
    click(byId("confirm-confirm"));
    await settle();
    expect(byId("toast").textContent).toContain("Le schéma a bien été créé dans Grist");
    expect(byId("commit-schema-btn").hidden).toBe(true); // plus rien à envoyer de nouveau
  });

  it("si l'envoi échoue, le message dit que rien n'a été écrit et le brouillon reste", async () => {
    await startInGrist();
    window.grist.docApi.applyUserActions = async () => {
      throw new Error("refusé");
    };
    click(byId("edit-mode-toggle"));
    stageTable("Auteurs");
    click(byId("commit-schema-btn"));
    click(byId("confirm-confirm"));
    await settle();
    expect(byId("toast").textContent).toContain("rien n'a été écrit");
    expect(cardIds()).toContain("Auteurs");
  });

  it("document neuf : message d'accueil et commandes inactives, le mode édition les réactive", async () => {
    await startInGrist([]);
    expect(isShown("empty-state")).toBe(true);
    expect(byId("canvas-wrap").hasAttribute("inert")).toBe(true);
    click(byId("edit-mode-toggle"));
    expect(isShown("empty-state")).toBe(false);
    expect(byId("canvas-wrap").hasAttribute("inert")).toBe(false);
  });
});

describe("bouton « Télécharger »", () => {
  const exportFullPdf = vi.fn(() => "modele.pdf");
  const exportFocusPdf = vi.fn(() => "focus.pdf");

  beforeEach(async () => {
    // Le dessin du PDF a ses propres tests : ici, on vérifie seulement ce qui est demandé.
    vi.doMock("../src/render/pdfExport.js", () => ({ exportFullPdf, exportFocusPdf }));
    await startDemo();
  });
  afterEach(() => vi.doUnmock("../src/render/pdfExport.js"));

  it("« Toutes les liaisons » télécharge le modèle entier, une table choisie son focus", () => {
    click(byId("mode-all"));
    click(byId("download-pdf"));
    expect(exportFullPdf.mock.lastCall[0].tables).toHaveLength(ALL_TABLES);
    expect(byId("toast").textContent).toBe("PDF téléchargé : modele.pdf");

    clickTitle("Livres");
    click(byId("download-pdf"));
    const request = exportFocusPdf.mock.lastCall[0];
    expect(request.focusedId).toBe("Livres");
    expect(request.fullTables.map((t) => t.id).sort()).toEqual(["Adherents", "Exemplaires", "Livres"]);
  });

  it("depuis un téléphone, le PDF garde le rangement en colonnes", async () => {
    await startDemo(PHONE);
    click(byId("phone-pdf"));
    const { positions } = exportFocusPdf.mock.lastCall[0];
    expect(new Set(Object.values(positions).map(({ x }) => x)).size).toBe(3);
  });
});

describe("sur téléphone", () => {
  const topOf = (id) => parseFloat(cardOf(id).style.top);
  const isExpanded = (id) => byId(id).getAttribute("aria-expanded") === "true";
  const tapInList = (id) => click(document.querySelector(`.sidebar-row[data-table="${id}"]`));

  beforeEach(() => startDemo(PHONE));

  it("s'ouvre sur « Livres », avec ses tables liées empilées dessous", () => {
    expect(document.body.classList.contains("is-phone")).toBe(true);
    expect(byId("focus-name").textContent).toBe("Livres");
    expect(cardIds()).toEqual(["Adherents", "Exemplaires", "Livres"]);
    expect(topOf("Livres")).toBeLessThan(topOf("Exemplaires"));
    expect(topOf("Exemplaires")).toBeLessThan(topOf("Adherents"));
    expect(new Set(cards().map((card) => card.style.left)).size).toBe(1);
    expect(visibleWires()).toHaveLength(2);
  });

  it("choisir une table dans la liste l'affiche et ferme la liste", () => {
    click(byId("phone-tables"));
    expect(isExpanded("phone-tables")).toBe(true);
    tapInList("Abonnements");
    expect(byId("focus-name").textContent).toBe("Abonnements");
    expect(isExpanded("phone-tables")).toBe(false);
  });

  it("toucher le fond, ou la table déjà choisie, ne quitte pas la table", () => {
    dragWithPointer(byId("canvas-wrap"), 0, 0);
    clickTitle("Livres");
    expect(cardIds()).toEqual(["Adherents", "Exemplaires", "Livres"]);
  });

  it.each(["legend", "health"])("toucher le titre du volet « %s » le ferme", (name) => {
    click(byId(`phone-${name}`));
    click(byId(`${name}-toggle`));
    expect(byId(name === "legend" ? "legend" : "health-panel").classList.contains("is-collapsed")).toBe(true);
    expect(isExpanded(`phone-${name}`)).toBe(false);
    expect(document.body.classList.contains("has-sheet")).toBe(false);
  });

  it("un seul volet à la fois ; le fond sombre et Échap les ferment", () => {
    click(byId("phone-legend"));
    click(byId("phone-health"));
    expect(isExpanded("phone-legend")).toBe(false);
    expect(byId("legend").classList.contains("is-collapsed")).toBe(true);
    expect(byId("health-panel").classList.contains("is-collapsed")).toBe(false);
    click(byId("phone-veil"));
    expect(isExpanded("phone-health")).toBe(false);
    click(byId("phone-legend"));
    press(document.body, "Escape");
    expect(isExpanded("phone-legend")).toBe(false);
    expect(document.body.classList.contains("has-sheet")).toBe(false);
  });

  it("la recherche empile les tables trouvées ; la fermer rend la dernière table", () => {
    click(byId("phone-search"));
    search("titre");
    expect(cards()).toHaveLength(4);
    expect(new Set(cards().map((card) => card.style.left)).size).toBe(1);
    click(byId("phone-search"));
    expect(byId("search").value).toBe("");
    expect(byId("focus-name").textContent).toBe("Livres");
    expect(cardIds()).toEqual(["Adherents", "Exemplaires", "Livres"]);
  });

  it("sans résultat, ou champ vidé : la table reste affichée et le champ reste ouvert", () => {
    const pile = ["Adherents", "Exemplaires", "Livres"];
    click(byId("phone-search"));
    search("zzz");
    expect(cardIds()).toEqual(pile);
    expect(byId("search-empty").hidden).toBe(false);
    search("titre");
    expect(byId("search-empty").hidden).toBe(true);
    expect(cards()).toHaveLength(4);
    search("");
    expect(cardIds()).toEqual(pile);
    expect(isExpanded("phone-search")).toBe(true);
  });

  it("chercher depuis « Tout voir » l'éteint ; fermer la recherche y revient", () => {
    click(byId("phone-all"));
    click(byId("phone-search"));
    expect(cards()).toHaveLength(ALL_TABLES);
    search("titre");
    expect(byId("phone-all").getAttribute("aria-pressed")).toBe("false");
    press(document.body, "Escape");
    expect(isExpanded("phone-search")).toBe(false);
    expect(cards()).toHaveLength(ALL_TABLES);
    expect(byId("phone-all").getAttribute("aria-pressed")).toBe("true");
  });

  it("tourner le téléphone garde la table et ses tables dépliées", () => {
    click(cardOf("Exemplaires").querySelector(".summary-row"));
    const rows = cardOf("Exemplaires").querySelectorAll(".field-row").length;
    const left = cardOf("Livres").style.left;
    resizeScreen({ width: 720 });
    expect(cardIds()).toEqual(["Adherents", "Exemplaires", "Livres"]);
    expect(cardOf("Exemplaires").querySelectorAll(".field-row")).toHaveLength(rows);
    expect(cardOf("Livres").style.left).not.toBe(left);
    click(cardOf("Exemplaires").querySelector(".collapse-btn"));
    expect(cardOf("Exemplaires").querySelector(".summary-row")).not.toBeNull();
  });

  it("une ligne de « Santé » ouvre sa table et ferme le volet", () => {
    click(byId("phone-health"));
    expect(byId("canvas-wrap").hasAttribute("inert")).toBe(true);
    const chip = document.querySelector("#health-body .health-item-chip");
    click(chip);
    expect(byId("focus-name").textContent).toBe(chip.querySelector(".chip-table").textContent);
    expect(isExpanded("phone-health")).toBe(false);
    expect(byId("canvas-wrap").hasAttribute("inert")).toBe(false);
  });

  it("la croix ferme la liste des tables", () => {
    click(byId("phone-tables"));
    click(byId("sidebar-close"));
    expect(isExpanded("phone-tables")).toBe(false);
  });

  it("après avoir choisi un résultat, rouvrir la recherche rend les résultats", () => {
    click(byId("phone-search"));
    search("titre");
    clickTitle("Rayon_Histoire");
    expect(isExpanded("phone-search")).toBe(false);
    click(byId("phone-search"));
    expect(byId("search").value).toBe("titre");
    expect(cards()).toHaveLength(4);
  });

  it("« Tout voir » montre toutes les tables et liaisons, une table choisie revient à la pile", () => {
    click(byId("phone-all"));
    expect(cards()).toHaveLength(ALL_TABLES);
    expect(visibleWires()).toHaveLength(7);
    expect(byId("phone-all").getAttribute("aria-pressed")).toBe("true");
    clickTitle("Abonnements");
    expect(cardIds()).toEqual(["Abonnements", "Adherents"]);
    expect(byId("phone-all").getAttribute("aria-pressed")).toBe("false");
  });
});

describe("sur téléphone, dans un document Grist", () => {
  it("s'ouvre sur la table qui a le plus de liaisons", async () => {
    const links = [["Emprunts", "Livres"], ["Emprunts", "Adherents"]];
    await startInGrist(["Livres", "Adherents", "Emprunts"], { viewport: PHONE, links });
    expect(byId("focus-name").textContent).toBe("Emprunts");
    expect(cardIds()).toEqual(["Adherents", "Emprunts", "Livres"]);
  });

  it("s'ouvre aussi sans aucune liaison, et dans un document sans table", async () => {
    await startInGrist(["Livres", "Adherents"], { viewport: PHONE });
    expect(cardIds()).toEqual(["Adherents"]);
    await startInGrist([], { viewport: PHONE });
    expect(cards()).toHaveLength(0);
    expect(isShown("empty-state")).toBe(true);
  });
});

describe("écran qui change", () => {
  it("zone de taille 0 au démarrage, puis téléphone : la pile remplit la largeur", async () => {
    await startDemo(PHONE);
    const expected = view();
    await startDemo({ ...PHONE, width: 0, height: 0 });
    resizeScreen(PHONE);
    expect(view()).toEqual(expected);
  });

  it("zone de taille 0 au démarrage, puis ordinateur : toutes les tables", async () => {
    await startDemo({ ...PHONE, width: 0, height: 0 });
    resizeScreen({ width: 1100, height: 700, isPhone: false });
    expect(cards()).toHaveLength(ALL_TABLES);
    expect(document.body.classList.contains("is-phone")).toBe(false);
  });

  it("devenu étroit pendant le mode édition : l'affichage de téléphone vient en le quittant", async () => {
    await startDemo();
    click(byId("edit-mode-toggle"));
    resizeScreen(PHONE);
    expect(document.body.classList.contains("is-phone")).toBe(false);
    click(byId("edit-mode-toggle"));
    expect(document.body.classList.contains("is-phone")).toBe(true);
    expect(byId("focus-name").textContent).toBe("Livres");
  });
});

describe("sur ordinateur", () => {
  it("rien de la version téléphone n'est actif", async () => {
    await startDemo();
    expect(document.body.classList.contains("is-phone")).toBe(false);
    expect(cards()).toHaveLength(ALL_TABLES);
    expect(isShown("focus-banner")).toBe(false);
  });
});
