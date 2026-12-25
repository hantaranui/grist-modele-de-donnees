import { describe, it, expect } from "vitest";
import {
  fieldAnchor,
  tableAnchor,
  elbowPath,
  cardinalityMarker,
  connectorPath,
  canvasPointFromClient,
  focusWireRoutes
} from "../src/geometry.js";
import { CARD_W, HEADER_H, ROW_H } from "../src/constants.js";

describe("fieldAnchor", () => {
  it("place l'ancre au bord droit de la carte par défaut, au niveau de la ligne du champ", () => {
    const positions = { Livres: { x: 100, y: 50 } };
    const anchor = fieldAnchor(positions, "Livres", 2);
    expect(anchor.x).toBe(100 + CARD_W);
    expect(anchor.y).toBe(50 + HEADER_H + 2 * ROW_H + ROW_H / 2);
  });

  it("place l'ancre au bord gauche quand side vaut 'left'", () => {
    const positions = { Livres: { x: 100, y: 50 } };
    const anchor = fieldAnchor(positions, "Livres", 2, "left");
    expect(anchor.x).toBe(100);
    expect(anchor.y).toBe(50 + HEADER_H + 2 * ROW_H + ROW_H / 2);
  });
});

describe("tableAnchor", () => {
  it("place l'ancre au bord gauche de l'en-tête sans décalage", () => {
    const positions = { Abonnement: { x: 40, y: 40 } };
    const anchor = tableAnchor(positions, "Abonnement");
    expect(anchor).toEqual({ x: 40, y: 40 + HEADER_H / 2 });
  });

  it("applique le décalage vertical fourni", () => {
    const positions = { Abonnement: { x: 40, y: 40 } };
    const anchor = tableAnchor(positions, "Abonnement", 11);
    expect(anchor.y).toBe(40 + HEADER_H / 2 + 11);
  });
});

describe("elbowPath", () => {
  it("trace une ligne droite quand les deux points sont à la même hauteur", () => {
    expect(elbowPath({ x: 0, y: 50 }, { x: 200, y: 50 })).toBe("M 0 50 L 200 50");
  });

  it("route un coude horizontal-vertical-horizontal avec des coins arrondis", () => {
    const path = elbowPath({ x: 0, y: 0 }, { x: 200, y: 100 });
    expect(path).toBe("M 0 0 L 92 0 Q 100 0 100 8 L 100 92 Q 100 100 108 100 L 200 100");
  });

  it("retombe sur des coins vifs quand l'espace est trop petit pour arrondir", () => {
    const path = elbowPath({ x: 0, y: 0 }, { x: 1, y: 0.5 });
    expect(path).toBe("M 0 0 L 0.5 0 L 0.5 0.5 L 1 0.5");
  });
});

describe("cardinalityMarker", () => {
  it("« un » : un trait perpendiculaire en retrait du point d'ancrage", () => {
    expect(cardinalityMarker({ x: 10, y: 20 }, 1, "one")).toBe("M 2 14 L 2 26");
  });

  it("« un » : le retrait s'inverse selon le sens du fil", () => {
    expect(cardinalityMarker({ x: 10, y: 20 }, -1, "one")).toBe("M 18 14 L 18 26");
  });

  it("« plusieurs » : une fourche à deux branches partant du point d'ancrage", () => {
    expect(cardinalityMarker({ x: 10, y: 20 }, 1, "many")).toBe("M 10 20 L 0 14 M 10 20 L 0 26");
  });
});

describe("connectorPath", () => {
  const a = { x: 0, y: 0 };
  const b = { x: 200, y: 0 };

  it("référence simple : fourche (plusieurs) côté source, trait (un) côté cible", () => {
    expect(connectorPath(a, b, "ref")).toBe(
      "M 0 0 L 200 0 M 0 0 L -10 -6 M 0 0 L -10 6 M 192 -6 L 192 6"
    );
  });

  it("référence multiple : c'est l'inverse — trait côté source, fourche côté cible", () => {
    expect(connectorPath(a, b, "reflist")).toBe(
      "M 0 0 L 200 0 M -8 -6 L -8 6 M 200 0 L 190 -6 M 200 0 L 190 6"
    );
  });
});

describe("tableAnchor : côté", () => {
  const positions = { T: { x: 40, y: 60 } };

  it("place l'ancre au bord gauche par défaut", () => {
    expect(tableAnchor(positions, "T").x).toBe(40);
  });

  it("place l'ancre au bord droit quand side vaut 'right'", () => {
    expect(tableAnchor(positions, "T", 0, "right")).toEqual({ x: 40 + CARD_W, y: 60 + HEADER_H / 2 });
  });

  it("le côté droit applique aussi le décalage vertical", () => {
    expect(tableAnchor(positions, "T", 5, "right").y).toBe(60 + HEADER_H / 2 + 5);
  });
});

describe("elbowPath et connectorPath : midRatio", () => {
  const a = { x: 0, y: 0 };
  const b = { x: 200, y: 100 };

  it("elbowPath : sans midRatio, le résultat est identique à midRatio = 0,5", () => {
    expect(elbowPath(a, b)).toBe(elbowPath(a, b, 8, 0.5));
  });

  it("elbowPath : le segment vertical est déplacé avec midRatio", () => {
    expect(elbowPath(a, b, 8, 0.25)).toBe("M 0 0 L 42 0 Q 50 0 50 8 L 50 92 Q 50 100 58 100 L 200 100");
  });

  it("elbowPath : midRatio proche de 1 rapproche le segment vertical de l'arrivée", () => {
    expect(elbowPath(a, b, 8, 0.75)).toBe("M 0 0 L 142 0 Q 150 0 150 8 L 150 92 Q 150 100 158 100 L 200 100");
  });

  it("elbowPath : midRatio est sans effet quand les deux points sont à la même hauteur", () => {
    expect(elbowPath({ x: 0, y: 5 }, { x: 200, y: 5 }, 8, 0.2)).toBe("M 0 5 L 200 5");
  });

  it("connectorPath : sans midRatio, le résultat est identique à midRatio = 0,5", () => {
    expect(connectorPath(a, b, "ref")).toBe(connectorPath(a, b, "ref", 0.5));
  });

  it("connectorPath : le fil suit midRatio et les marques de cardinalité restent les mêmes", () => {
    const moved = connectorPath(a, b, "ref", 0.25);
    const normal = connectorPath(a, b, "ref");
    expect(moved.startsWith(elbowPath(a, b, 8, 0.25))).toBe(true);
    expect(moved).not.toBe(normal);
    expect(moved.slice(elbowPath(a, b, 8, 0.25).length)).toBe(normal.slice(elbowPath(a, b).length));
  });
});

describe("focusWireRoutes", () => {
  // Table choisie F au centre, une table à gauche (L) et une à droite (R).
  const positions = {
    F: { x: 500, y: 0 },
    L: { x: 100, y: 0 },
    L2: { x: 100, y: 300 },
    R: { x: 900, y: 0 },
    R2: { x: 900, y: 300 },
    X: { x: 900, y: 600 }
  };

  it("table liée à droite : le fil part du bord droit de la table choisie vers le bord gauche de l'autre", () => {
    const routes = focusWireRoutes([{ key: "k", from: "F", to: "R", fieldIndex: 0 }], positions, "F");
    expect(routes.get("k")).toEqual({ fromSide: "right", toSide: "left", midRatio: 0.5 });
  });

  it("table liée à gauche : le fil part du bord gauche de la table choisie vers le bord droit de l'autre", () => {
    const routes = focusWireRoutes([{ key: "k", from: "F", to: "L", fieldIndex: 0 }], positions, "F");
    expect(routes.get("k")).toEqual({ fromSide: "left", toSide: "right", midRatio: 0.5 });
  });

  // Modifié : une liaison entrante simple reçoit maintenant un targetOffset
  // (redistribué par focusWireRoutes, ici 0 faute de décalage fourni). Le
  // toEqual d'origine, sans targetOffset, ne convenait plus.
  it("liaison dans l'autre sens (l'autre table est la source) : les côtés sont inversés", () => {
    const routes = focusWireRoutes([{ key: "k", from: "R", to: "F", fieldIndex: 0 }], positions, "F");
    expect(routes.get("k")).toEqual({ fromSide: "left", toSide: "right", midRatio: 0.5, targetOffset: 0 });
    const routesLeft = focusWireRoutes([{ key: "k", from: "L", to: "F", fieldIndex: 0 }], positions, "F");
    expect(routesLeft.get("k")).toEqual({ fromSide: "right", toSide: "left", midRatio: 0.5, targetOffset: 0 });
  });

  it("liaison dans les deux sens vers la même table : deux voies verticales à des abscisses différentes", () => {
    const routes = focusWireRoutes(
      [
        { key: "a", from: "F", to: "R", fieldIndex: 0 },
        { key: "b", from: "R", to: "F", fieldIndex: 0 }
      ],
      positions,
      "F"
    );
    expect(routes.size).toBe(2);
    // midRatio se mesure depuis le départ : on le convertit en abscisse réelle.
    const xFocus = positions.F.x + CARD_W;
    const xOther = positions.R.x;
    const laneX = (key, fromX, toX) => fromX + (toX - fromX) * routes.get(key).midRatio;
    expect(routes.get("a").fromSide).toBe("right");
    expect(routes.get("b").fromSide).toBe("left");
    expect(laneX("a", xFocus, xOther)).not.toBe(laneX("b", xOther, xFocus));
  });

  it("plusieurs liaisons du même côté : des voies verticales différentes, strictement entre 0 et 1", () => {
    const connections = [
      { key: "a", from: "F", to: "R", fieldIndex: 0 },
      { key: "b", from: "F", to: "R2", fieldIndex: 0 },
      { key: "c", from: "F", to: "X", fieldIndex: 0 }
    ];
    const routes = focusWireRoutes(connections, positions, "F");
    const ratios = ["a", "b", "c"].map((k) => routes.get(k).midRatio);
    expect(new Set(ratios).size).toBe(3);
    ratios.forEach((r) => {
      expect(r).toBeGreaterThan(0);
      expect(r).toBeLessThan(1);
    });
  });

  it("deux liaisons vers la même table, triées par fieldIndex : voies différentes", () => {
    const connections = [
      { key: "b", from: "F", to: "R", fieldIndex: 3 },
      { key: "a", from: "F", to: "R", fieldIndex: 1 }
    ];
    const routes = focusWireRoutes(connections, positions, "F");
    expect(routes.get("a").midRatio).toBe(1 / 3);
    expect(routes.get("b").midRatio).toBe(2 / 3);
  });

  it("les liaisons de gauche et de droite ont chacune leurs propres voies", () => {
    const connections = [
      { key: "r", from: "F", to: "R", fieldIndex: 0 },
      { key: "l", from: "F", to: "L", fieldIndex: 0 }
    ];
    const routes = focusWireRoutes(connections, positions, "F");
    expect(routes.get("r").fromSide).toBe("right");
    expect(routes.get("l").fromSide).toBe("left");
    expect(routes.get("r").midRatio).toBe(0.5);
    expect(routes.get("l").midRatio).toBe(0.5);
  });

  it("ignore les liaisons qui ne touchent pas la table choisie", () => {
    const routes = focusWireRoutes([{ key: "k", from: "L", to: "R", fieldIndex: 0 }], positions, "F");
    expect(routes.size).toBe(0);
  });

  it("ignore une table liée à elle-même", () => {
    const routes = focusWireRoutes([{ key: "k", from: "F", to: "F", fieldIndex: 0 }], positions, "F");
    expect(routes.has("k")).toBe(false);
  });

  it("ignore une liaison vers une table sans position", () => {
    const routes = focusWireRoutes([{ key: "k", from: "F", to: "Inconnue", fieldIndex: 0 }], positions, "F");
    expect(routes.size).toBe(0);
  });

  it("renvoie une Map vide si la table choisie n'a pas de position", () => {
    const routes = focusWireRoutes([{ key: "k", from: "Z", to: "R", fieldIndex: 0 }], positions, "Z");
    expect(routes.size).toBe(0);
  });

  it("renvoie une Map vide sans aucune liaison", () => {
    expect(focusWireRoutes([], positions, "F").size).toBe(0);
  });
});

// Construit les trois segments d'un fil : horizontal, vertical, horizontal.
function wireSegments(a, b, midRatio) {
  const midX = a.x + (b.x - a.x) * midRatio;
  return [
    { type: "h", y: a.y, x1: Math.min(a.x, midX), x2: Math.max(a.x, midX) },
    { type: "v", x: midX, y1: Math.min(a.y, b.y), y2: Math.max(a.y, b.y) },
    { type: "h", y: b.y, x1: Math.min(midX, b.x), x2: Math.max(midX, b.x) }
  ];
}

// Deux segments de fils différents se coupent, se touchent ou se superposent.
function segmentsTouch(s, t) {
  if (s.type === "h" && t.type === "v") {
    return t.x > s.x1 && t.x < s.x2 && s.y >= t.y1 && s.y <= t.y2;
  }
  if (s.type === "v" && t.type === "h") return segmentsTouch(t, s);
  if (s.type === "h") return s.y === t.y && Math.min(s.x2, t.x2) > Math.max(s.x1, t.x1);
  return s.x === t.x && Math.min(s.y2, t.y2) > Math.max(s.y1, t.y1);
}

// Nombre de paires de fils qui se croisent.
function countCrossings(wires) {
  let count = 0;
  for (let i = 0; i < wires.length; i++) {
    for (let j = i + 1; j < wires.length; j++) {
      const hit = wires[i].some((s) => wires[j].some((t) => segmentsTouch(s, t)));
      if (hit) count++;
    }
  }
  return count;
}

// Segments réels de chaque liaison, d'après les routes calculées.
function wiresFromRoutes(connections, positions, routes) {
  return connections.map((c) => {
    const r = routes.get(c.key);
    const a = fieldAnchor(positions, c.from, c.fieldIndex, r.fromSide);
    const b = c.bidirectional
      ? fieldAnchor(positions, c.to, c.toFieldIndex, r.toSide)
      : tableAnchor(positions, c.to, r.targetOffset ?? c.targetOffset ?? 0, r.toSide);
    return wireSegments(a, b, r.midRatio);
  });
}

describe("détection de croisements (outil des tests)", () => {
  it("repère deux fils qui se croisent", () => {
    const w1 = wireSegments({ x: 0, y: 0 }, { x: 100, y: 100 }, 0.5);
    const w2 = wireSegments({ x: 0, y: 50 }, { x: 100, y: 0 }, 0.8);
    expect(countCrossings([w1, w2])).toBe(1);
  });

  it("ne signale rien pour deux fils séparés", () => {
    const w1 = wireSegments({ x: 0, y: 0 }, { x: 100, y: 20 }, 0.5);
    const w2 = wireSegments({ x: 0, y: 200 }, { x: 100, y: 300 }, 0.5);
    expect(countCrossings([w1, w2])).toBe(0);
  });
});

describe("focusWireRoutes : liaisons d'un même côté sans croisement", () => {
  it("2 tables liées à droite qui descendent : aucun croisement", () => {
    const positions = {
      F: { x: 0, y: 0 },
      A: { x: 900, y: 300 },
      B: { x: 900, y: 600 }
    };
    const connections = [
      { key: "a", from: "F", to: "A", fieldIndex: 0 },
      { key: "b", from: "F", to: "B", fieldIndex: 1 }
    ];
    const routes = focusWireRoutes(connections, positions, "F");
    // La liaison vers la table la plus basse prend la voie la plus proche.
    expect(routes.get("b").midRatio).toBeCloseTo(1 / 3);
    expect(routes.get("a").midRatio).toBeCloseTo(2 / 3);
    expect(countCrossings(wiresFromRoutes(connections, positions, routes))).toBe(0);
  });

  it("3 tables liées dont une monte : aucun croisement", () => {
    const positions = {
      F: { x: 500, y: 400 },
      U: { x: 900, y: 0 },
      D1: { x: 900, y: 700 },
      D2: { x: 900, y: 1000 }
    };
    const connections = [
      { key: "u", from: "F", to: "U", fieldIndex: 0 },
      { key: "d1", from: "F", to: "D1", fieldIndex: 1 },
      { key: "d2", from: "F", to: "D2", fieldIndex: 2 }
    ];
    const routes = focusWireRoutes(connections, positions, "F");
    // Voies depuis la table choisie : la liaison qui monte d'abord, puis celles qui descendent en ordre inverse.
    expect(routes.get("u").midRatio).toBeCloseTo(1 / 4);
    expect(routes.get("d2").midRatio).toBeCloseTo(2 / 4);
    expect(routes.get("d1").midRatio).toBeCloseTo(3 / 4);
    expect(countCrossings(wiresFromRoutes(connections, positions, routes))).toBe(0);
  });
});

describe("focusWireRoutes : targetOffset et objets d'entrée", () => {
  const positions = {
    F: { x: 500, y: 0 },
    T1: { x: 900, y: 0 },
    T2: { x: 900, y: 300 }
  };

  it("redistribue les targetOffset de haut en bas : la liaison la plus haute reçoit le plus petit", () => {
    // Au départ, la liaison venant de la table la plus haute (T1) a le plus grand décalage.
    const connections = [
      { key: "a", from: "T1", to: "F", fieldIndex: 0, targetOffset: 20 },
      { key: "b", from: "T2", to: "F", fieldIndex: 0, targetOffset: 5 }
    ];
    const routes = focusWireRoutes(connections, positions, "F");
    expect(routes.get("a").targetOffset).toBe(5);
    expect(routes.get("b").targetOffset).toBe(20);
  });

  it("une liaison sortante n'a pas de targetOffset dans sa route", () => {
    const routes = focusWireRoutes([{ key: "k", from: "F", to: "T1", fieldIndex: 0 }], positions, "F");
    expect(routes.get("k")).not.toHaveProperty("targetOffset");
  });

  it("une liaison bidirectionnelle n'a pas de targetOffset dans sa route", () => {
    const connections = [{ key: "k", from: "T1", to: "F", fieldIndex: 0, bidirectional: true, toFieldIndex: 1 }];
    const routes = focusWireRoutes(connections, positions, "F");
    expect(routes.get("k")).not.toHaveProperty("targetOffset");
  });

  it("ne modifie pas les objets connections reçus", () => {
    const connections = [
      { key: "a", from: "T1", to: "F", fieldIndex: 0, targetOffset: 20 },
      { key: "b", from: "T2", to: "F", fieldIndex: 0, targetOffset: 5 },
      { key: "c", from: "F", to: "T2", fieldIndex: 2 }
    ];
    const copie = JSON.parse(JSON.stringify(connections));
    // Objets gelés : toute écriture lèverait une erreur (modules en mode strict).
    connections.forEach((c) => Object.freeze(c));
    Object.freeze(connections);
    expect(() => focusWireRoutes(connections, positions, "F")).not.toThrow();
    expect(connections).toEqual(copie);
  });
});

describe("focusWireRoutes : arrivées qui se superposent (liaisons sortantes)", () => {
  // Départ sur F, ligne du champ 0 : y = HEADER_H + ROW_H / 2.
  const FIELD0_Y = HEADER_H + ROW_H / 2;
  // Arrivée en en-tête de la table liée : y = pos.y + HEADER_H / 2 (sans décalage).
  const yForArrival = (y) => y - HEADER_H / 2;

  it("deux liaisons du même côté dont les traits se superposeraient : l'arrivée est décalée", () => {
    const positions = {
      F: { x: 0, y: 0 },
      A: { x: 900, y: yForArrival(FIELD0_Y) }, // arrive à la hauteur du départ de b
      B: { x: 900, y: 600 }
    };
    const connections = [
      { key: "a", from: "F", to: "A", fieldIndex: 0 },
      { key: "b", from: "F", to: "B", fieldIndex: 0 }
    ];
    const routes = focusWireRoutes(connections, positions, "F");
    expect(routes.get("a").targetOffset).toBe(8); // premier décalage essayé
  });

  it("l'autre liaison, sans conflit, n'est pas décalée", () => {
    const positions = {
      F: { x: 0, y: 0 },
      A: { x: 900, y: yForArrival(FIELD0_Y) },
      B: { x: 900, y: 600 }
    };
    const connections = [
      { key: "a", from: "F", to: "A", fieldIndex: 0 },
      { key: "b", from: "F", to: "B", fieldIndex: 0 }
    ];
    const routes = focusWireRoutes(connections, positions, "F");
    expect(routes.get("b")).not.toHaveProperty("targetOffset");
  });

  it("sans conflit : aucun décalage ajouté", () => {
    const positions = {
      F: { x: 0, y: 0 },
      A: { x: 900, y: 300 },
      B: { x: 900, y: 600 }
    };
    const connections = [
      { key: "a", from: "F", to: "A", fieldIndex: 0 },
      { key: "b", from: "F", to: "B", fieldIndex: 1 }
    ];
    const routes = focusWireRoutes(connections, positions, "F");
    expect(routes.get("a")).not.toHaveProperty("targetOffset");
    expect(routes.get("b")).not.toHaveProperty("targetOffset");
  });

  it("une arrivée à 6 px ou plus d'une autre extrémité n'est pas décalée", () => {
    const positions = {
      F: { x: 0, y: 0 },
      A: { x: 900, y: yForArrival(FIELD0_Y + 6) },
      B: { x: 900, y: 600 }
    };
    const connections = [
      { key: "a", from: "F", to: "A", fieldIndex: 0 },
      { key: "b", from: "F", to: "B", fieldIndex: 0 }
    ];
    expect(focusWireRoutes(connections, positions, "F").get("a")).not.toHaveProperty("targetOffset");
  });

  it("une liaison bidirectionnelle n'est jamais décalée, même en conflit", () => {
    const positions = {
      F: { x: 0, y: 0 },
      A: { x: 900, y: 0 },
      B: { x: 900, y: 600 }
    };
    // Le champ miroir de A (ligne 0) arrive à la même hauteur que le départ de b.
    const connections = [
      { key: "a", from: "F", to: "A", fieldIndex: 0, bidirectional: true, toFieldIndex: 0 },
      { key: "b", from: "F", to: "B", fieldIndex: 0 }
    ];
    const routes = focusWireRoutes(connections, positions, "F");
    expect(routes.get("a")).not.toHaveProperty("targetOffset");
  });

  it("le décalage ne modifie pas les objets connections reçus", () => {
    const positions = {
      F: { x: 0, y: 0 },
      A: { x: 900, y: yForArrival(FIELD0_Y) },
      B: { x: 900, y: 600 }
    };
    const connections = [
      { key: "a", from: "F", to: "A", fieldIndex: 0, targetOffset: 0 },
      { key: "b", from: "F", to: "B", fieldIndex: 0 }
    ];
    const copie = JSON.parse(JSON.stringify(connections));
    connections.forEach((c) => Object.freeze(c));
    expect(() => focusWireRoutes(connections, positions, "F")).not.toThrow();
    expect(connections).toEqual(copie);
  });
});

describe("canvasPointFromClient", () => {
  it("convertit une position écran en coordonnées canvas non zoomées, au zoom 1 sans défilement", () => {
    const rect = { left: 10, top: 20 };
    expect(canvasPointFromClient(110, 120, rect, 0, 0, 1)).toEqual({ x: 100, y: 100 });
  });

  it("tient compte du défilement du canvas", () => {
    const rect = { left: 0, top: 0 };
    expect(canvasPointFromClient(50, 60, rect, 200, 300, 1)).toEqual({ x: 250, y: 360 });
  });

  it("divise par le niveau de zoom", () => {
    const rect = { left: 0, top: 0 };
    expect(canvasPointFromClient(100, 100, rect, 0, 0, 2)).toEqual({ x: 50, y: 50 });
  });
});
