import { connectedTables } from "./data/connections.js";

// Identifiants de la table choisie et de ses tables liées (sans rien modifier).
export function focusTableIds(connections, focusedId) {
  const ids = new Set(connectedTables(connections, focusedId));
  ids.add(focusedId);
  return ids;
}

// Tables liées à la table choisie, dans l'ordre donné à focusLayout :
// d'abord selon la position du champ de liaison dans la table choisie, puis
// par ordre alphabétique (français). Une liaison qui arrive sur la table
// choisie sans champ miroir n'a pas de champ dans cette table : elle passe
// après les autres. Renvoie un tableau de tables (la table choisie en est exclue).
export function focusLinkedTablesOrdered(tables, connections, focusedId) {
  const byId = new Map(tables.map((t) => [t.id, t]));
  const rank = new Map(); // id de la table liée -> plus petite position de champ
  const note = (otherId, index) => {
    if (otherId === focusedId || !byId.has(otherId)) return;
    rank.set(otherId, Math.min(rank.has(otherId) ? rank.get(otherId) : Infinity, index));
  };
  connections.forEach((c) => {
    if (c.from === focusedId) note(c.to, c.fieldIndex);
    if (c.to === focusedId) note(c.from, c.bidirectional ? c.toFieldIndex : Infinity);
  });
  return [...rank.keys()]
    .sort((a, b) => {
      const ra = rank.get(a);
      const rb = rank.get(b);
      if (ra !== rb) return ra < rb ? -1 : 1; // Infinity compare bien avec un nombre
      return a.localeCompare(b, "fr");
    })
    .map((id) => byId.get(id));
}

// Résume les tables liées : la table choisie reste inchangée, chaque table
// liée est copiée avec seulement ses champs qui font une liaison avec la table
// choisie (ordre d'origine conservé). Une copie reçoit hiddenFieldCount (champs
// retirés) et totalFieldCount (champs d'origine). Une table sans champ retiré
// est renvoyée telle quelle. Rien n'est modifié dans les paramètres.
//
// Les fieldIndex des liaisons reçues ne sont plus valables sur le résultat :
// il faut recalculer les liaisons avec buildConnections(résultat). Cela
// fonctionne, car les champs gardés (ref, name, type, reverseField) sont
// conservés tels quels et pointent vers la table choisie, toujours présente ;
// une paire miroir reste complète (champ de la liée + champ de la choisie).
// expandedIds : tables résumées que l'on a dépliées. Elles sont copiées avec
// tous leurs champs, isExpanded: true et totalFieldCount (sans hiddenFieldCount).
export function summarizeLinkedTables(tables, connections, focusedId, expandedIds = new Set()) {
  // Pour chaque table liée : positions des champs qui touchent la table choisie.
  const keptIndexes = new Map();
  const keep = (tableId, index) => {
    if (!keptIndexes.has(tableId)) keptIndexes.set(tableId, new Set());
    keptIndexes.get(tableId).add(index);
  };
  connections.forEach((c) => {
    if (c.from === focusedId && c.to !== focusedId) {
      // La table liée est la cible : seul un champ miroir la représente.
      if (c.bidirectional) keep(c.to, c.toFieldIndex);
    } else if (c.to === focusedId && c.from !== focusedId) {
      // La table liée est la source : son champ de liaison est gardé.
      keep(c.from, c.fieldIndex);
    }
  });

  return tables.map((table) => {
    if (table.id === focusedId) return table;
    const kept = keptIndexes.get(table.id) || new Set();
    const fields = table.fields.filter((_, index) => kept.has(index));
    const hiddenFieldCount = table.fields.length - fields.length;
    if (hiddenFieldCount === 0) return table;
    // Table dépliée : tous les champs, repérée par isExpanded.
    if (expandedIds.has(table.id)) {
      return { ...table, fields: [...table.fields], isExpanded: true, totalFieldCount: table.fields.length };
    }
    return { ...table, fields, hiddenFieldCount, totalFieldCount: table.fields.length };
  });
}

// Classes posées sur les cartes :
// - is-active : la table choisie ET ses tables liées ;
// - is-chosen : la table choisie seulement (en-tête doré) ;
// - is-dimmed : toutes les autres (estompées).
export function applyFocusStyles(canvasContent, connections, focusedId) {
  const related = focusedId ? connectedTables(connections, focusedId) : null;
  canvasContent.querySelectorAll(".table-card").forEach((card) => {
    const id = card.dataset.id;
    card.classList.remove("is-active", "is-chosen", "is-dimmed");
    if (!focusedId) return;
    if (id === focusedId) card.classList.add("is-chosen");
    if (id === focusedId || (related && related.has(id))) {
      card.classList.add("is-active");
    } else {
      card.classList.add("is-dimmed");
    }
  });
}
