// Name matching rules. Pure functions. Ported from 4.0 engine/matching.py.

export const MATCHING_MODES = Object.freeze(["exact", "normalized"]);

/** Point-name key. Leading zeros stay significant for points. */
export function matchKey(name, mode) {
  if (mode === "exact") return name;
  if (mode === "normalized") {
    // NFKC + case folding, letters and digits only (Python: casefold() + isalnum()).
    const folded = name.normalize("NFKC").toLowerCase().replace(/ß/g, "ss");
    return [...folded].filter((c) => /[\p{L}\p{N}]/u.test(c)).join("");
  }
  throw new Error("Unknown matching criterion");
}

/**
 * Remove a REQUIRED, case-sensitive prefix/suffix. null = the name does not carry the rule.
 * stripAffix("II-01_INT", "", "_INT") -> "II-01"; stripAffix("II-01", "", "_INT") -> null
 */
export function stripAffix(name, prefix = "", suffix = "") {
  if (prefix) {
    if (!name.startsWith(prefix)) return null;
    name = name.slice(prefix.length);
  }
  if (suffix) {
    if (!name.endsWith(suffix)) return null;
    name = name.slice(0, -suffix.length);
  }
  return name || null;
}

/** Loose key for pairing CONTAINERS in suggestions only: "IO LINK 1" == "IO-LINK-01". */
export function containerKey(name) {
  return matchKey(name, "normalized").replace(/\d+/g, (d) => d.replace(/^0+(?=\d)/, ""));
}
