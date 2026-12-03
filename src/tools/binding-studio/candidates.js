// Ranking source candidates for one destination and deciding whether one clearly wins.
// Pure. Exact and normalized lookups use an index; context/segment/similar tiers scan the pool
// only when the rule asks for "similar" and nothing stronger matched.

import { matchKey } from "./matching.js";
import { compareNames, proximity, withoutContext, SIMILAR_MIN, SIMILAR_MARGIN } from "./similarity.js";

const STRONG = new Set(["exact", "normalized", "numbers", "context", "segment"]);
export const MATCHING = Object.freeze(["exact", "normalized", "similar"]);

export class CandidateIndex {
  /**
   * @param {object[]} pool candidate source objects
   * @param {(obj: object) => string|null} nameOf name compared with the wanted key (null = not a candidate)
   */
  constructor(pool, nameOf) {
    this.entries = [];
    this.byKey = new Map();
    for (const obj of pool) {
      const name = nameOf(obj);
      if (!name) continue;
      const entry = { obj, name };
      this.entries.push(entry);
      const k = matchKey(name, "normalized");
      if (!this.byKey.has(k)) this.byKey.set(k, []);
      this.byKey.get(k).push(entry);
    }
  }

  /**
   * Candidates for one destination, best first.
   * @param {string} wanted the destination key
   * @param {{mode: string, context: string[], destination: string[], accepts: (obj) => boolean, equipment?: string[]}} options
   *   equipment: normalized names of the destination's equipment folders (e.g. "ahu01")
   * @returns {{obj: object, name: string, method: string, score: number, near: number}[]}
   */
  rank(wanted, { mode, context, destination, accepts, equipment = [] }) {
    const core = withoutContext(wanted, context.map((c) => matchKey(c, "normalized")).filter(Boolean)) || "";
    // A tag (name with numbers, e.g. "TT-101") is an identifier: never matched loosely.
    const tagLike = /\d/.test(core);
    // A generic name ("SysFail", "Maint") exists under many pieces of equipment: the source must sit
    // under the destination's own equipment folder.
    const sameEquipment = (obj) =>
      tagLike || !equipment.length || obj.path.some((n) => equipment.some((e) => matchKey(n, "normalized").includes(e)));
    const score = (entries) =>
      entries
        .filter((e) => accepts(e.obj) && sameEquipment(e.obj))
        .map((e) => ({ ...e, match: compareNames(wanted, e.name, { mode, context }) }))
        .filter((e) => e.match)
        .map((e) => ({ obj: e.obj, name: e.name, method: e.match.method, score: e.match.score, near: proximity(destination, e.obj.path) }));
    let list = score(this.byKey.get(matchKey(wanted, "normalized")) || []);
    if (!list.length && mode === "similar") list = score(this.entries).filter((c) => !tagLike || STRONG.has(c.method));
    // Strong matches: the nearest folder wins, then the better tier. Similar matches: score first.
    const rankOf = (c) => (STRONG.has(c.method) ? 1 : 0);
    return list.sort(
      (a, b) => rankOf(b) - rankOf(a) || (rankOf(a) ? b.near - a.near || b.score - a.score : b.score - a.score || b.near - a.near),
    );
  }
}

/**
 * Does one candidate clearly win?
 * Strong tiers win on score, then on folder proximity. A "similar" match must reach
 * SIMILAR_MIN and beat the runner-up by SIMILAR_MARGIN.
 * @returns {{status: "proposed"|"ambiguous"|"unmatched", pick?: object}}
 */
export function choose(list) {
  if (!list.length) return { status: "unmatched" };
  const [a, b] = list;
  if (STRONG.has(a.method)) {
    if (!b || !STRONG.has(b.method) || a.near > b.near || (a.near === b.near && a.score > b.score)) return { status: "proposed", pick: a };
    return { status: "ambiguous" };
  }
  if (a.score < SIMILAR_MIN) return { status: "unmatched" };
  if (!b || a.score - b.score >= SIMILAR_MARGIN) return { status: "proposed", pick: a };
  return { status: "ambiguous" };
}

const METHOD_LABEL = {
  exact: "Exact name",
  normalized: "Normalized name",
  numbers: "Same name, numbers without leading zeros",
  element: "Only slot of the same element",
  context: "Same name without equipment words",
  segment: "Last part of the name",
  similar: "Similar name",
};
export const methodLabel = (m) => METHOD_LABEL[m] || m;
