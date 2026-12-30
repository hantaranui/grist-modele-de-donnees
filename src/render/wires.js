import { fieldAnchor, tableAnchor, connectorPath, lanePath } from "../geometry.js";

const SVG_NS = "http://www.w3.org/2000/svg";

// Calcul commun (écran et PDF) : pour chaque liaison, le tracé SVG « d »
// (fil + marques de cardinalité). Renvoie [{ conn, d }]. Aucun écran touché.
// routes (facultatif, mode focus) : Map clé de liaison -> { fromSide, toSide, midRatio, targetOffset? }
// (voir focusWireRoutes) ou, sur téléphone, { fromSide, toSide, targetOffset, laneX }
// (voir stackWireRoutes dans phoneLayout.js). Une liaison sans route (ou hors focus) garde le
// tracé habituel : départ à droite, arrivée à gauche, voie au milieu.
export function computeWirePaths(connections, positions, routes = null) {
  return connections.map((c) => {
    const route = routes ? routes.get(c.key) : null;
    const a = fieldAnchor(positions, c.from, c.fieldIndex, route ? route.fromSide : "right");
    const b = c.bidirectional
      ? fieldAnchor(positions, c.to, c.toFieldIndex, route ? route.toSide : "left")
      : tableAnchor(
          positions,
          c.to,
          // En focus, la route peut imposer un point d'arrivée (anti-croisement).
          route && route.targetOffset !== undefined ? route.targetOffset : c.targetOffset,
          route ? route.toSide : "left"
        );
    // Téléphone : la liaison passe par une voie à gauche des cartes.
    if (route && route.laneX !== undefined) return { conn: c, d: lanePath(a, b, c.kind, route.laneX) };
    return { conn: c, d: connectorPath(a, b, c.kind, route ? route.midRatio : 0.5) };
  });
}

export function renderWires(svg, connections, positions, routes = null) {
  svg.innerHTML = "";
  const frag = document.createDocumentFragment();
  computeWirePaths(connections, positions, routes).forEach(({ conn: c, d }) => {
    const path = document.createElementNS(SVG_NS, "path");
    path.classList.add("wire");
    if (c.isStaged) path.classList.add("is-staged");
    path.dataset.key = c.key;
    path.setAttribute("d", d);
    frag.appendChild(path);
  });
  svg.appendChild(frag);
}

// Fonction pure : détermine les classes CSS et l'opacité à appliquer à un fil
// selon l'état courant (focus, mode "toutes les liaisons", survol).
export function wireVisualState(conn, state) {
  const isFocusRelated = Boolean(state.focused) && (conn.from === state.focused || conn.to === state.focused);
  const isHovered = state.hoveredConn === conn.key;

  if (isHovered) return { classes: ["is-hovered"], opacity: "" };

  if (state.focused) {
    if (isFocusRelated) return { classes: ["is-active"], opacity: "" };
    if (state.showAll) return { classes: [], opacity: 0.12 };
    return { classes: ["is-hidden"], opacity: "" };
  }

  if (state.showAll) return { classes: [], opacity: "" };
  return { classes: ["is-hidden"], opacity: "" };
}

export function updateWireVisibility(svg, connections, state) {
  const byKey = new Map(connections.map((c) => [c.key, c]));
  svg.querySelectorAll(".wire").forEach((el) => {
    const conn = byKey.get(el.dataset.key);
    if (!conn) return;
    el.classList.remove("is-active", "is-hovered", "is-hidden");
    const { classes, opacity } = wireVisualState(conn, state);
    classes.forEach((c) => el.classList.add(c));
    el.style.opacity = opacity === "" ? "" : String(opacity);
  });
}
