// Evidence-ranked rule suggestions. Never applied automatically.
// Ported from 4.0 engine/suggest.py: every candidate rule is planned for real and only
// offered when it would propose or confirm bindings.

import { makeScope, pathKey, isUnder } from "./domain.js";
import { containerKey, matchKey } from "./matching.js";
import { sourceTypes, destinationTypes } from "./planner.js";
import { GENERIC, parseGraphicSlot } from "./scenarios.js";

const USEFUL = ["proposed", "already_bound"];
const READ_POINTS = sourceTypes("tcp_to_iv");
const IV_POINTS = new Set(["server.point.AV", "server.point.BV"]);
const LOCAL_POINTS = destinationTypes("iv_to_local");
const MAX_AFFIX_WORK = 250_000; // name comparisons per container pair before affix detection is skipped

const useful = (counts) => USEFUL.reduce((n, s) => n + (counts.get(s) || 0), 0);

function simulate(project, scope) {
  try {
    const counts = new Map();
    for (const d of project.plan([scope])) counts.set(d.status, (counts.get(d.status) || 0) + 1);
    return counts;
  } catch {
    return null;
  }
}

/** Most frequent prefix/suffix explaining destination names as source name + affix. */
function affixes(destNames, sourceNames) {
  if (destNames.size * sourceNames.size > MAX_AFFIX_WORK) return [];
  const suffixes = new Map();
  const prefixes = new Map();
  const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  for (const d of destNames) {
    if (sourceNames.has(d)) continue;
    for (const s of sourceNames) {
      if (d.length <= s.length) continue;
      if (d.startsWith(s)) bump(suffixes, d.slice(s.length));
      if (d.endsWith(s)) bump(prefixes, d.slice(0, d.length - s.length));
    }
  }
  const top = (m) => [...m].reduce((best, e) => (e[1] > best[1] ? e : best))[0];
  const out = [];
  if (suffixes.size) out.push({ dest_suffix: top(suffixes) });
  if (prefixes.size) out.push({ dest_prefix: top(prefixes) });
  return out;
}

const serverOf = (project, path) => project.servers.get(project.object(path).document);
const sameServer = (a, b) => a.length === b.length && a.every((t, i) => t === b[i]);

function rank(project, scenario, sources, destinations) {
  const best = [];
  for (const [dest, dnames] of destinations) {
    const options = [];
    for (const [src, snames] of sources) {
      if (pathKey(src) === pathKey(dest) || !sameServer(serverOf(project, src), serverOf(project, dest))) continue;
      const sameName = containerKey(src[src.length - 1]) === containerKey(dest[dest.length - 1]);
      let exact = 0;
      for (const n of dnames) if (snames.has(n)) exact++;
      if (!sameName && exact < 2) continue;
      const rules = [...(exact ? [{}] : []), ...affixes(dnames, snames)];
      for (const rule of rules) {
        const scope = makeScope(src, dest, scenario, rule);
        const counts = simulate(project, scope);
        if (!counts) continue;
        const u = useful(counts);
        if (u) options.push({ rank: [u, sameName ? 1 : 0, Object.keys(rule).length ? 0 : 1], sameName, scope, counts, rule });
      }
    }
    if (!options.length) continue;
    const cmp = (a, b) => b.rank[0] - a.rank[0] || b.rank[1] - a.rank[1] || b.rank[2] - a.rank[2];
    options.sort(cmp); // stable: equal ranks keep discovery order, like Python's sort(reverse=True)
    const [top, second] = options;
    if (second && cmp(top, second) === 0 && pathKey(second.scope.source) !== pathKey(top.scope.source)) continue; // engineer must choose
    const total = [...top.counts.values()].reduce((a, b) => a + b, 0);
    let evidence = `${useful(top.counts)} of ${total} points match`;
    if (Object.keys(top.rule).length)
      evidence +=
        " using name rule " +
        Object.entries(top.rule)
          .map(([k, v]) => `${k.replace(/_/g, " ")} "${v}"`)
          .join(", ");
    evidence += "; container names " + (top.sameName ? "match" : "differ (matched on point names)");
    best.push({
      scope: top.scope,
      confidence: top.sameName ? "high" : "medium",
      evidence,
      counts: Object.fromEntries([...top.counts].sort()),
    });
  }
  // The planner forbids overlapping destinations: keep the stronger of nested folders.
  const strength = (s) => USEFUL.reduce((n, k) => n + (s.counts[k] || 0), 0);
  const accepted = [];
  for (const s of best.sort((a, b) => strength(b) - strength(a) || a.scope.destination.length - b.scope.destination.length)) {
    const d = s.scope.destination;
    if (accepted.some((a) => isUnder(a.scope.destination, d) || isUnder(d, a.scope.destination))) continue;
    accepted.push(s);
  }
  return accepted;
}

function directNames(project, types, containerOf) {
  const groups = new Map(); // pathKey -> [path, Set(names)]
  for (const obj of project.objects.values()) {
    if (!types.has(obj.type)) continue;
    const container = containerOf(obj);
    if (!container) continue;
    const k = pathKey(container);
    if (!groups.has(k)) groups.set(k, [container, new Set()]);
    groups.get(k)[1].add(obj.path[obj.path.length - 1]);
  }
  return [...groups.values()];
}

const IO_INPUTS = { has: (t) => t.startsWith("io.point.") && !t.includes("Output") };

/**
 * One rule per application workflow and top-level folder of each server's Application folder
 * (Alarms, Trend Log, Programs, Graphics…), with similar-name matching, when it would bind something.
 */
function applicationSuggestions(project) {
  const out = [];
  for (const app of [...project.objects.values()].filter((o) => o.path.length === 2 && o.path[1] === "Application")) {
    for (const scenario of ["program_output_to_iv", "point_to_alarm", "point_to_trend", "point_to_program", "point_to_graphic"]) {
      const all = GENERIC[scenario].destinations(project, makeScope(app.path, app.path, scenario));
      const folders = new Map();
      for (const d of all)
        if (d.endpoint.path.length > app.path.length + 1)
          folders.set(d.endpoint.path[app.path.length], (folders.get(d.endpoint.path[app.path.length]) || 0) + 1);
      for (const [folder, n] of folders) {
        const scope = makeScope(app.path, [...app.path, folder], scenario, { matching: "similar" });
        const counts = simulate(project, scope);
        if (!counts || !useful(counts)) continue;
        out.push({
          scope,
          confidence: "medium",
          evidence: `${useful(counts)} of ${n} destinations would be bound or are already bound; similar names are marked for review`,
          counts: Object.fromEntries([...counts].sort()),
        });
      }
    }
  }
  return out;
}

const COPY_MIN_SHARED = 3; // slot names a reference must share with the new object
const slotName = (name) => matchKey(parseGraphicSlot(name).key, "normalized").replace(/\d+/g, (d) => d.replace(/^0+(?=\d)/, ""));

/**
 * Copy rules: a graphic or program with unbound slots, and the bound object of the same kind
 * (graphic or program) whose bound slot names it shares most. Offered only when the copy would
 * bind something.
 */
function copySuggestions(project) {
  const kindOf = (o) => {
    const t = project.types.get(o.type);
    if (!t?.slots.length) return null;
    return t.base === "tgml.TGML" ? "graphic" : t.slots.some((x) => x.variableReference === "Application") ? "program" : null;
  };
  const objects = [...project.objects.values()].filter(kindOf);
  const boundSlots = new Map(); // object path key -> normalized names of its bound slots
  for (const b of project.bindings) {
    const k = pathKey(b.destination.path);
    if (!boundSlots.has(k)) boundSlots.set(k, new Set());
    if (b.source?.property) boundSlots.get(k).add(slotName(b.destination.property));
  }
  const out = [];
  for (const target of objects) {
    const mine = project.types.get(target.type).slots.map((x) => slotName(x.name));
    const free = mine.length - (boundSlots.get(pathKey(target.path))?.size || 0);
    if (free <= 0) continue;
    let best = null;
    for (const ref of objects) {
      if (ref === target || kindOf(ref) !== kindOf(target)) continue;
      if (isUnder(ref.path, target.path) || isUnder(target.path, ref.path)) continue;
      const theirs = boundSlots.get(pathKey(ref.path));
      if (!theirs) continue;
      const shared = mine.filter((n) => theirs.has(n)).length;
      if (shared >= COPY_MIN_SHARED && (!best || shared > best.shared)) best = { ref, shared };
    }
    if (!best) continue;
    const scope = makeScope(best.ref.path, target.path, "copy_bindings", { matching: "similar" });
    const counts = simulate(project, scope);
    if (!counts?.get("proposed")) continue;
    out.push({
      scope,
      confidence: "medium",
      evidence: `${best.shared} slot names shared with the bound "${best.ref.path.at(-1)}"; ${counts.get("proposed")} bindings would be copied`,
      counts: Object.fromEntries([...counts].sort()),
    });
  }
  return out;
}

/**
 * Suggested rules, sorted by workflow then destination.
 * @returns {{scope: object, confidence: "high"|"medium", evidence: string, counts: Record<string, number>}[]}
 */
export function rankSuggestions(project) {
  const deviceOf = (obj) => {
    for (let i = obj.path.length - 1; i > 0; i--)
      if (project.object(obj.path.slice(0, i))?.type === "modbus.network.TCPDevice") return obj.path.slice(0, i);
    return null;
  };
  const parent = (obj) => obj.path.slice(0, -1);
  const devices = directNames(project, READ_POINTS, deviceOf);
  const ivFolders = directNames(project, IV_POINTS, parent);
  const localFolders = directNames(project, LOCAL_POINTS, parent);
  const out = rank(project, "tcp_to_iv", devices, ivFolders);
  // Device communication status: only beside an accepted read scope with a matching BV.
  for (const s of [...out]) {
    const status = {
      ...s.scope,
      scenario: "device_status_to_iv",
      matching: "exact",
      dest_prefix: "",
      dest_suffix: "",
      source_prefix: "",
      source_suffix: "",
    };
    const counts = simulate(project, status);
    if (counts && useful(counts)) {
      out.push({
        scope: status,
        confidence: s.confidence,
        evidence: `"${status.status_point}" BV beside matched device points`,
        counts: Object.fromEntries([...counts].sort()),
      });
    }
  }
  out.push(...rank(project, "iv_to_local", ivFolders, localFolders));
  // Internal variables fed by IO points, in folders no Modbus rule already covers.
  const taken = out.filter((x) => x.scope.scenario === "tcp_to_iv").map((x) => x.scope.destination);
  const free = ivFolders.filter(([p]) => !taken.some((t) => isUnder(p, t) || isUnder(t, p)));
  out.push(...rank(project, "io_to_iv", directNames(project, IO_INPUTS, parent), free));
  out.push(...applicationSuggestions(project));
  out.push(...copySuggestions(project));
  const comparePath = (a, b) => (pathKey(a) < pathKey(b) ? -1 : pathKey(a) > pathKey(b) ? 1 : 0);
  return out.sort((a, b) =>
    a.scope.scenario < b.scope.scenario
      ? -1
      : a.scope.scenario > b.scope.scenario
        ? 1
        : comparePath(a.scope.destination, b.scope.destination),
  );
}
