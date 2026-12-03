// Similar-name matching for points whose names are not equal, even after normalizing.
// Pure functions. Used by the generic planner (unit 07); the Modbus workflows keep
// exact/normalized matching unless a rule asks for "similar".
//
// Tiers, best first (score):
//   exact 1.00 · normalized 0.95 · context 0.90 (equipment/folder names removed)
//   segment 0.88 (last dotted segment, e.g. graphic slot "Fan.A.SI-01" ↔ "SI-01")
//   similar 0.50–0.85 (token overlap with BMS abbreviations)

import { matchKey } from "./matching.js";

/** Common BMS abbreviations → one canonical token. */
const ABBREVIATIONS = Object.freeze({
  sts: "status",
  stat: "status",
  st: "status",
  cmd: "command",
  flt: "fault",
  fail: "fault",
  failure: "fault",
  rst: "reset",
  alm: "alarm",
  alrm: "alarm",
  sys: "system",
  sp: "setpoint",
  stpt: "setpoint",
  temp: "temperature",
  tmp: "temperature",
  hum: "humidity",
  rh: "humidity",
  press: "pressure",
  prs: "pressure",
  pres: "pressure",
  spd: "speed",
  pos: "position",
  dmp: "damper",
  dpr: "damper",
  fb: "feedback",
  en: "enable",
  ena: "enable",
  enbl: "enable",
  inh: "inhibit",
  maint: "maintenance",
  rt: "runtime",
  run: "run",
  sa: "supply",
  ra: "return",
  oa: "outdoor",
  ea: "exhaust",
  hoa: "handoffauto",
  min: "minimum",
  max: "maximum",
  avg: "average",
  ctrl: "control",
  ctl: "control",
  val: "value",
  vlv: "valve",
  sig: "signal",
  req: "request",
  trig: "trigger",
  pwr: "power",
});

/** Words that define what a signal is; a name may not gain or lose one in a "similar" match. */
const ROLE_WORDS = new Set([
  "setpoint",
  "alarm",
  "fault",
  "command",
  "reset",
  "inhibit",
  "enable",
  "runtime",
  "mismatch",
  "status",
  "mode",
  "feedback",
  "trigger",
  "request",
  "position",
  "speed",
  "minimum",
  "maximum",
  "average",
  "handoffauto",
  "power",
]);

/**
 * Tokens of a name: split on separators, camelCase and letter/digit boundaries,
 * lower-cased, abbreviations expanded. Tag-like chunks (letters+digits such as
 * "AH0101", "01A") are kept whole so equipment numbers stay significant.
 */
export function tokens(name) {
  const out = [];
  for (const chunk of name.normalize("NFKC").split(/[^\p{L}\p{N}]+/u)) {
    if (!chunk) continue;
    if (/\p{L}/u.test(chunk) && /\p{N}/u.test(chunk)) {
      out.push(chunk.toLowerCase()); // tag fragment: keep together
      continue;
    }
    for (const part of chunk.split(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})/u)) {
      const t = part.toLowerCase();
      if (t) out.push(ABBREVIATIONS[t] || t);
    }
  }
  return out;
}

const key = (name) => matchKey(name, "normalized");

/** Remove context words (equipment/folder names, already normalized) from a name; null when nothing is left. */
export function withoutContext(name, context) {
  let k = key(name);
  // Longest first so "ahu01a" goes before "ahu01".
  for (const c of [...context].sort((a, b) => b.length - a.length)) if (c.length >= 3 && k.includes(c)) k = k.split(c).join("");
  return k || null;
}

function tokenScore(a, b, context) {
  const ctx = new Set([...context].flatMap((c) => tokens(c)));
  const A = new Set(tokens(a).filter((t) => !ctx.has(t)));
  const B = new Set(tokens(b).filter((t) => !ctx.has(t)));
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const t of A) if (B.has(t)) shared++;
  // One name's words must contain the other's ("SysMaint" ⊇ "Maint"); partial overlaps
  // ("FanSts" / "FanFlt") are different signals.
  if (!shared || (shared !== A.size && shared !== B.size)) return 0;
  // The extra words must not change what the signal is ("Pressure" vs "SA Press SP").
  for (const t of [...A, ...B]) if (!(A.has(t) && B.has(t)) && ROLE_WORDS.has(t)) return 0;
  // Single-letter tokens (Fan "A") must agree: different letters mean different equipment.
  const letters = (S) =>
    [...S]
      .filter((t) => t.length === 1 && /\p{L}/u.test(t))
      .sort()
      .join("");
  if (letters(A) !== letters(B) && letters(A) && letters(B)) return 0;
  const jaccard = shared / (A.size + B.size - shared);
  if (jaccard < 0.5) return 0; // one short word inside a long name ("Cmd" / "SysStartStopCmd") is too weak
  return Math.min(0.85, 0.6 + 0.25 * jaccard);
}

/**
 * How well a candidate name matches a wanted key.
 * @param {string} wanted the destination key (e.g. point name, slot without ".Value")
 * @param {string} candidate the source object's name (affixes already stripped)
 * @param {{mode: "exact"|"normalized"|"similar", context?: string[]}} options context = names whose
 *   words are not significant here (equipment and folder names around the destination)
 * @returns {{method: string, score: number} | null}
 */
export function compareNames(wanted, candidate, { mode, context = [] }) {
  if (wanted === candidate) return { method: "exact", score: 1 };
  if (mode === "exact") return null;
  const kw = key(wanted);
  const kc = key(candidate);
  if (kw && kw === kc) return { method: "normalized", score: 0.95 };
  if (mode === "normalized") return null;
  // "PU-00102" and "PU-0102": the same number written with more leading zeros.
  const noZeros = (n) => key(n.replace(/\d+/g, (d) => d.replace(/^0+(?=\d)/, "")));
  if (noZeros(wanted) && noZeros(wanted) === noZeros(candidate)) return { method: "numbers", score: 0.92 };
  const ctx = context.map(key).filter(Boolean);
  const sw = withoutContext(wanted, ctx);
  const sc = withoutContext(candidate, ctx);
  if (sw && sc && sw === sc && sw.length >= 3) return { method: "context", score: 0.9 };
  const segment = wanted.includes(".") ? wanted.slice(wanted.lastIndexOf(".") + 1) : null;
  if (segment && key(segment) && key(segment) === kc) return { method: "segment", score: 0.88 };
  const s = tokenScore(wanted, candidate, ctx);
  return s ? { method: "similar", score: Number(s.toFixed(2)) } : null;
}

/**
 * Words shared between two folder paths (equipment, system names) as a 0–1 proximity.
 * Used to break ties between candidates in favour of the same equipment folder.
 */
export function proximity(destinationPath, candidatePath) {
  const words = (p) => new Set(p.flatMap((n) => tokens(n)).filter((t) => t.length > 1));
  const D = words(destinationPath);
  const C = words(candidatePath);
  if (!D.size || !C.size) return 0;
  let shared = 0;
  for (const t of D) if (C.has(t)) shared++;
  return shared / D.size;
}

export const SIMILAR_MIN = 0.6;
export const SIMILAR_MARGIN = 0.15;
