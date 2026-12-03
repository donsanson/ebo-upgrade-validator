// Conservative planning and graph validation; never changes an existing edge.
// Ported from 4.0 engine/planner.py. Statuses, reasons and rules are unchanged.

import {
  endpointKey,
  pathKey,
  comparePaths,
  compareEndpoints,
  isUnder,
  pathText,
  relative,
  resolve,
  samePath,
  sortAttributes,
} from "./domain.js";
import { matchKey, stripAffix } from "./matching.js";
import { GENERIC } from "./scenarios.js";
import { CandidateIndex, choose, methodLabel, MATCHING } from "./candidates.js";

// Capability table deliberately limited to proven roles. Unknown semantics are never permission to write.
export const PAIRS = Object.freeze({
  tcp_to_iv: [
    ["modbus.point.AnalogInput", "server.point.AV"],
    ["modbus.point.BinaryInput", "server.point.BV"],
    ["modbus.point.BinaryInputBitmask", "server.point.BV"],
  ],
  iv_to_local: [
    ["server.point.AV", "modbus.point.AnalogValue"],
    ["server.point.BV", "modbus.point.BinaryValue"],
  ],
  iv_to_output: [["server.point.BV", "modbus.point.BinaryOutput"]],
  device_status_to_iv: [["modbus.network.TCPDevice", "server.point.BV"]],
});
export const SCENARIOS = Object.freeze([...Object.keys(PAIRS), ...Object.keys(GENERIC)]);
export const UPSTREAM = Object.freeze(["tcp_to_iv", "device_status_to_iv"]); // planned before publishing scenarios
const FEEDS_VARIABLES = Object.freeze(["io_to_iv", "program_output_to_iv", "point_to_iv"]); // also planned first
const OPEN = new Set(["unmatched", "ambiguous"]);
export const WARNING_CODES = Object.freeze(new Set(["external_not_supplied", "version_not_qualified"]));
export const QUALIFIED_VERSIONS = Object.freeze(["7.1.2.171", "7.1.1.132"]);
export const WRAPPERS = Object.freeze(["modbus.point.ModbusRegisterGroup", "modbus.point.BitmaskOutputRegister"]);
const pairSet = (scenario) => new Set(PAIRS[scenario].map(([a, b]) => `${a}>${b}`));
export const sourceTypes = (scenario) => new Set(PAIRS[scenario].map(([a]) => a));
export const destinationTypes = (scenario) => new Set(PAIRS[scenario].map(([, b]) => b));

/** Attributes of a proposed <Reference>. Defaults reproduce 3.0 exactly. */
export function referenceAttributes(scope, sourceProperty = "Value") {
  if (!/^-?\d+(\.\d+)?$/.test(scope.delta_filter)) throw new Error("DeltaFilter must be numeric");
  if (scope.retransmit !== "0" && scope.retransmit !== "1") throw new Error("Retransmit must be 0 or 1");
  if (!/^[1-9]\d{0,5}$/.test(scope.transfer_rate)) throw new Error("TransferRate must be a positive integer");
  return [
    ["DeltaFilter", scope.delta_filter],
    ["Property", sourceProperty],
    ["Retransmit", scope.retransmit],
    ["TransferRate", scope.transfer_rate],
  ];
}

const decision = (destination, status, reason, binding = null) => ({ destination, status, reason, binding });
const push = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));

export class Project {
  /** @param {Iterable<object>} documents parsed exports (reader.js) */
  constructor(documents) {
    this.documents = [];
    this.objects = new Map(); // pathKey -> object
    this.bindings = [];
    this.incoming = new Map(); // endpointKey -> bindings
    this.outgoing = new Map(); // endpointKey -> bindings
    this.servers = new Map(); // document id -> server path
    this.types = new Map(); // type name -> declaration
    this.shadowed = []; // { document, root, by, objects } parts of a larger export replaced by a dedicated export
    const seen = new Set();
    const docs = [];
    for (const doc of documents) {
      if (seen.has(doc.digest)) continue; // identical export supplied twice
      seen.add(doc.digest);
      docs.push(doc);
    }
    // An object belongs to the export whose root containing it is deepest, so a single graphic
    // exported on its own replaces the same graphic inside the full Application export.
    const rootOwner = new Map(); // root path key -> document id
    for (const doc of docs) for (const r of doc.roots) rootOwner.set(pathKey(r), rootOwner.has(pathKey(r)) ? null : doc.id);
    const ownerOf = (path) => {
      for (let i = path.length; i > 0; i--) {
        const k = pathKey(path.slice(0, i));
        if (rootOwner.has(k)) return rootOwner.get(k);
      }
      return null;
    };
    for (const doc of docs) {
      this.documents.push(doc);
      this.servers.set(doc.id, doc.server);
      for (const decl of doc.types) if (!this.types.has(decl.name)) this.types.set(decl.name, decl);
      const skipped = new Set();
      for (const obj of doc.objects) {
        const key = pathKey(obj.path);
        const owner = ownerOf(obj.path);
        if (owner && owner !== doc.id) {
          skipped.add(key);
          continue;
        }
        if (this.objects.has(key)) throw new Error("Overlapping exports require explicit reconciliation");
        this.objects.set(key, obj);
      }
      if (skipped.size) {
        const by = docs.find((d) => d.id === ownerOf(doc.objects.find((o) => skipped.has(pathKey(o.path))).path));
        this.shadowed.push({ document: doc.id, by: by.id, objects: skipped.size });
      }
      for (const edge of doc.bindings) {
        if (skipped.has(pathKey(edge.destination.path))) continue;
        this.bindings.push(edge);
        push(this.incoming, endpointKey(edge.destination), edge);
        push(this.outgoing, endpointKey(edge.source), edge);
      }
    }
  }

  object(path) {
    return this.objects.get(pathKey(path)) || null;
  }

  /** Graph/export issues: [{ code, path }]. Same codes as 3.0/4.0. */
  validate() {
    const issues = [];
    for (const doc of this.documents) {
      if (!QUALIFIED_VERSIONS.includes(doc.version)) issues.push({ code: "version_not_qualified", path: doc.server });
      if (doc.exportMode === "Standard") issues.push({ code: "standard_export_omits_bindings", path: doc.server });
    }
    for (const edges of this.incoming.values())
      if (edges.length > 1) issues.push({ code: "multiple_writers", path: edges[0].destination.path });
    for (const edge of this.bindings)
      if (!this.objects.has(pathKey(edge.source.path))) issues.push({ code: "external_not_supplied", path: edge.source.path });

    // Iterative strongly connected components (Kosaraju), O(V+E), bounded stack.
    const vertex = new Map();
    const adjacency = new Map();
    const reverse = new Map();
    for (const edge of this.bindings) {
      const s = endpointKey(edge.source);
      const d = endpointKey(edge.destination);
      vertex.set(s, edge.source);
      vertex.set(d, edge.destination);
      push(adjacency, s, d);
      push(reverse, d, s);
    }
    const order = [];
    const seen = new Set();
    const sorted = [...vertex.keys()].sort((a, b) => compareEndpoints(vertex.get(a), vertex.get(b)));
    for (const v of sorted) {
      if (seen.has(v)) continue;
      seen.add(v);
      const stack = [[v, 0]];
      while (stack.length) {
        const top = stack[stack.length - 1];
        const next = (adjacency.get(top[0]) || [])[top[1]++];
        if (next === undefined) {
          order.push(top[0]);
          stack.pop();
        } else if (!seen.has(next)) {
          seen.add(next);
          stack.push([next, 0]);
        }
      }
    }
    seen.clear();
    for (const v of order.reverse()) {
      if (seen.has(v)) continue;
      const component = [];
      const todo = [v];
      seen.add(v);
      while (todo.length) {
        const node = todo.pop();
        component.push(node);
        for (const n of reverse.get(node) || [])
          if (!seen.has(n)) {
            seen.add(n);
            todo.push(n);
          }
      }
      if (component.length > 1 || (adjacency.get(v) || []).includes(v)) {
        for (const k of component.sort((a, b) => compareEndpoints(vertex.get(a), vertex.get(b))))
          issues.push({ code: "cycle", path: vertex.get(k).path });
      }
    }
    return issues;
  }

  /** True when `target` is reachable from `start` through existing and `extra` edges. */
  reaches(start, target, extra = []) {
    const adjacency = new Map();
    for (const edge of extra) push(adjacency, endpointKey(edge.source), edge.destination);
    const goal = endpointKey(target);
    const todo = [start];
    const seen = new Set();
    while (todo.length) {
      const here = todo.pop();
      const key = endpointKey(here);
      if (key === goal) return true;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const e of this.outgoing.get(key) || []) todo.push(e.destination);
      for (const d of adjacency.get(key) || []) todo.push(d);
    }
    return false;
  }

  checkScope(scope) {
    if (!(scope.scenario in PAIRS) && !(scope.scenario in GENERIC)) throw new Error("Unsupported scenario");
    if (!scope.source.length || !scope.destination.length || scope.source[0] !== scope.destination[0])
      throw new Error("Scope crosses server boundary");
    for (const path of [scope.source, scope.destination])
      if (!this.object(path)) throw new Error("Scope container not in supplied exports");
    if (!samePath(this.servers.get(this.object(scope.source).document), this.servers.get(this.object(scope.destination).document)))
      throw new Error("Scope crosses server boundary");
    if (!MATCHING.includes(scope.matching)) throw new Error("Unknown matching criterion");
    if (scope.scenario === "copy_bindings" && (isUnder(scope.source, scope.destination) || isUnder(scope.destination, scope.source)))
      throw new Error("Copy: the reference and the new object must be different and not inside each other");
    referenceAttributes(scope);
  }

  statusTargets(scope) {
    return [...this.objects.values()].filter(
      (o) => isUnder(o.path, scope.destination) && o.type === "server.point.BV" && o.path[o.path.length - 1] === scope.status_point,
    );
  }

  hasAncestor(path, type) {
    for (let i = 1; i < path.length; i++) if (this.object(path.slice(0, i))?.type === type) return true;
    return false;
  }

  makeEdge(source, destination, scope, sourceProperty = "Value") {
    const reference = relative(destination.path, source.path);
    if (!samePath(resolve(destination.path, reference), source.path)) throw new Error("Generated path failed independent resolution");
    return {
      source,
      destination,
      reference,
      attributes: sortAttributes([...referenceAttributes(scope, sourceProperty), ["Object", reference]]),
    };
  }

  /**
   * Decide every destination point covered by the rules.
   * @param {object[]} scopes
   * @returns {object[]} decisions { destination, status, reason, binding }
   */
  plan(scopes) {
    const proposals = [];
    const decisions = [];
    const destinations = new Set();
    // Destinations owned by device-status scopes are decided there, not by a read scope on the same folder.
    const claimed = new Set();
    for (const scope of scopes) {
      if (scope.scenario !== "device_status_to_iv") continue;
      this.checkScope(scope);
      for (const t of this.statusTargets(scope)) claimed.add(endpointKey({ path: t.path, property: "Value" }));
    }
    // Rules that feed internal variables are planned before rules that read them.
    // Modbus reads first (4.0 order), then the other rules that feed internal variables, then copies
    // from a reference object (the most specific evidence), then the rest.
    const stage = (s) =>
      UPSTREAM.includes(s.scenario) ? 0 : FEEDS_VARIABLES.includes(s.scenario) ? 1 : s.scenario === "copy_bindings" ? 2 : 3;
    const ordered = [...scopes].sort((a, b) => stage(a) - stage(b));
    for (const scope of ordered) {
      this.checkScope(scope);
      const start = decisions.length;
      this.planScope(scope, proposals, decisions, destinations, claimed);
      // Each decision records which rule decided it and the name an explicit choice refers to.
      for (let i = 0; i < decisions.length; i++) {
        if (i < start && decisions[i].retakenBy !== scope) continue;
        delete decisions[i].retakenBy;
        decisions[i].rule = scopes.indexOf(scope);
        decisions[i].label ??=
          decisions[i].destination.property === "Value" ? decisions[i].destination.path.at(-1) : decisions[i].destination.property;
      }
    }
    return decisions;
  }

  /** Plan one rule (Modbus workflows here; device status and application workflows delegate). */
  planScope(scope, proposals, decisions, destinations, claimed) {
    if (scope.scenario === "device_status_to_iv") {
      this.planDeviceStatus(scope, proposals, decisions, destinations);
      return;
    }
    if (scope.scenario in GENERIC) {
      this.planGeneric(scope, proposals, decisions, destinations, claimed);
      return;
    }
    const pairs = pairSet(scope.scenario);
    const fromTypes = sourceTypes(scope.scenario);
    const aliases = new Map(scope.name_map);
    if (aliases.size !== scope.name_map.length || scope.name_map.some(([a, b]) => !a || !b))
      throw new Error("Duplicate/empty destination name mapping");
    const affix = Boolean(scope.dest_prefix || scope.dest_suffix);
    const keyMode = scope.matching === "similar" ? "normalized" : scope.matching; // similar = normalized index + fallback
    const sources = new Map(); // stripped key -> objects
    const sourcesByName = new Map(); // real name key -> objects (explicit name map)
    for (const obj of this.objects.values()) {
      if (!isUnder(obj.path, scope.source) || !fromTypes.has(obj.type)) continue;
      const name = obj.path[obj.path.length - 1];
      const stem = stripAffix(name, scope.source_prefix, scope.source_suffix);
      const key = stem ? matchKey(stem, keyMode) : "";
      if (key) push(sources, key, obj);
      push(sourcesByName, matchKey(name, keyMode), obj);
    }
    let targets = [...this.objects.values()].filter(
      (o) =>
        isUnder(o.path, scope.destination) &&
        (o.type.startsWith("server.point.") || o.type.startsWith("modbus.point.")) &&
        !WRAPPERS.includes(o.type),
    );
    if (scope.scenario === "iv_to_output") targets = targets.filter((o) => o.type === "modbus.point.BinaryOutput");
    for (const target of targets.sort((a, b) => comparePaths(a.path, b.path))) {
      const endpoint = { path: target.path, property: "Value" };
      const key = endpointKey(endpoint);
      if (claimed.has(key)) continue;
      if (destinations.has(key)) throw new Error("Destination occurs in overlapping scopes");
      destinations.add(key);
      const ownName = target.path[target.path.length - 1];
      const explicit = aliases.has(ownName);
      const name = explicit ? aliases.get(ownName) : stripAffix(ownName, scope.dest_prefix, scope.dest_suffix);
      const compatible = (s) => pairs.has(`${s.type}>${target.type}`);
      let candidates = [];
      let match = null;
      if (explicit && name.startsWith("/")) {
        const chosen = this.object(name.slice(1).split("/"));
        candidates = chosen && compatible(chosen) ? [chosen] : [];
      } else if (name) {
        const k = matchKey(name, keyMode);
        // Bug fix (4.0): an explicit map names the real source point, so it is looked up by the
        // real name first; the stripped key is the fallback (4.0 only used the stripped key).
        candidates = ((explicit && sourcesByName.get(k)) || sources.get(k) || []).filter(compatible);
        if (scope.matching === "similar" && !explicit && candidates.length !== 1) {
          const index = new CandidateIndex(
            [...this.objects.values()].filter((o) => isUnder(o.path, scope.source) && fromTypes.has(o.type)),
            (o) => stripAffix(o.path[o.path.length - 1], scope.source_prefix, scope.source_suffix),
          );
          const ranked = index.rank(name, {
            mode: "similar",
            context: target.path.slice(scope.destination.length, -1),
            destination: target.path,
            accepts: compatible,
          });
          const verdict = choose(ranked);
          candidates = verdict.pick ? [verdict.pick.obj] : ranked.map((r) => r.obj);
          if (verdict.pick) match = { method: verdict.pick.method, score: verdict.pick.score };
        }
      }
      const existing = this.incoming.get(key) || [];
      if (existing.length) {
        const identical =
          existing.length === 1 &&
          candidates.length === 1 &&
          endpointKey(existing[0].source) === endpointKey({ path: candidates[0].path, property: "Value" });
        decisions.push(
          decision(
            endpoint,
            identical ? "already_bound" : "occupied",
            "Existing reference preserved; destination cannot be overwritten",
            identical ? existing[0] : null,
          ),
        );
        continue;
      }
      if (!name) {
        decisions.push(decision(endpoint, "unmatched", "Destination name does not carry the scope prefix/suffix rule"));
        continue;
      }
      if (candidates.length !== 1) {
        decisions.push(
          decision(
            endpoint,
            candidates.length > 1 ? "ambiguous" : "unmatched",
            "Requires one exact-name, compatible source in explicit scope",
          ),
        );
        continue;
      }
      const source = { path: candidates[0].path, property: "Value" };
      const rolePath = scope.scenario === "tcp_to_iv" ? source.path : endpoint.path;
      const roleType = scope.scenario === "iv_to_local" ? "modbus.network.SlaveDevice" : "modbus.network.TCPDevice";
      if (!this.hasAncestor(rolePath, roleType)) {
        decisions.push(decision(endpoint, "unsupported_role", "Transport/device role is not supported by the verified profile"));
        continue;
      }
      const upstream = [
        ...(this.incoming.get(endpointKey(source)) || []),
        ...proposals.filter((e) => endpointKey(e.destination) === endpointKey(source)),
      ];
      if (scope.scenario === "iv_to_local" && upstream.length !== 1) {
        decisions.push(decision(endpoint, "upstream_not_established", "Publishing profile requires one existing incoming IV binding"));
        continue;
      }
      const edge = this.makeEdge(source, endpoint, scope);
      if (this.reaches(endpoint, source, proposals)) {
        decisions.push(decision(endpoint, "cycle", "Proposed edge would create feedback"));
        continue;
      }
      proposals.push(edge);
      const method = explicit
        ? "Explicit name map"
        : match && match.method !== "exact" && match.method !== "normalized"
          ? `${methodLabel(match.method)} (score ${match.score})`
          : (keyMode === "exact" ? "Exact" : "Normalized") + " name" + (affix ? " with prefix/suffix rule" : "");
      decisions.push({ ...decision(endpoint, "proposed", `${method} in explicit scope; review before export`, edge), match });
    }
  }

  /**
   * Application workflows (scenarios.js): every destination endpoint the rule covers gets a
   * decision; candidates are ranked by name (exact → normalized → equipment words removed →
   * last name part → similar) and folder proximity. Explicit map entries name the source by
   * name or by full path ("/Server/...").
   */
  planGeneric(scope, proposals, decisions, destinations, claimed) {
    const spec = GENERIC[scope.scenario];
    const aliases = new Map(scope.name_map);
    if (aliases.size !== scope.name_map.length || scope.name_map.some(([a, b]) => !a || !b))
      throw new Error("Duplicate/empty destination name mapping");
    const pool = spec.sources(this, scope);
    const indexes = new Map(); // one index per candidate-name variant (alarm names are stripped for alarm slots)
    const indexFor = (dest) => {
      const k = dest.wantsAlarm ? "alarm" : "value";
      if (!indexes.has(k)) indexes.set(k, new CandidateIndex(pool, (o) => spec.candidateName(o, scope, dest)));
      return indexes.get(k);
    };
    const dests = spec.destinations(this, scope).sort((a, b) => compareEndpoints(a.endpoint, b.endpoint));
    // Equipment folders: names with a number that are not the server's own infrastructure (IO modules, networks).
    const serverKey = matchKey(scope.destination[0], "normalized");
    const equipmentOf = (dest) =>
      dest.context.map((n) => matchKey(n, "normalized")).filter((k) => /\d/.test(k) && !k.includes(serverKey) && k.length >= 4);
    for (const dest of dests) {
      const endpoint = dest.endpoint;
      const key = endpointKey(endpoint);
      if (claimed.has(key)) continue;
      // Rules may overlap (an internal variable fed by IO or by a program; a graphic covered by a copy
      // rule and by the Graphics rule). In plan order, a later rule only decides what earlier rules left
      // unmatched or ambiguous; it never changes a destination that is already decided.
      let retake = -1;
      if (destinations.has(key)) {
        retake = decisions.findIndex((d) => endpointKey(d.destination) === key && OPEN.has(d.status));
        if (retake === -1) continue;
      }
      destinations.add(key);
      const record = (d) => {
        if (retake === -1) decisions.push(d);
        else if (!OPEN.has(d.status)) decisions[retake] = { ...d, retakenBy: scope };
      };
      const explicit = aliases.get(dest.label);
      let ranked;
      if (explicit) {
        // "/full/path" or "/full/path#Property" (program outputs, copied bindings: several per object).
        const [where, property] = explicit.split("#");
        const inPool = explicit.startsWith("/")
          ? pool.filter((o) => pathText(o.path) === where && (!property || o.property === property))
          : [];
        const chosen = inPool.length ? inPool : explicit.startsWith("/") ? [this.object(where.slice(1).split("/"))].filter(Boolean) : [];
        ranked = chosen.length
          ? chosen.map((obj) => ({ obj, name: obj.path.at(-1), method: "explicit", score: 1, near: 1 }))
          : indexFor(dest).rank(explicit, { mode: "exact", context: [], destination: endpoint.path, accepts: dest.accepts });
        ranked = ranked.filter((r) => dest.accepts(r.obj)).map((r) => ({ ...r, method: "explicit" }));
      } else {
        ranked = dest.key
          ? indexFor(dest).rank(dest.key, {
              mode: scope.matching,
              context: dest.context,
              destination: endpoint.path,
              accepts: dest.accepts,
              equipment: equipmentOf(dest),
            })
          : [];
        if (spec.adjust) ranked = spec.adjust(ranked, scope);
      }
      const candidates = ranked
        .slice(0, 5)
        .map((r) => ({ path: r.obj.path, property: r.obj.property, type: r.obj.type, method: r.method, score: r.score }));
      const verdict = explicit
        ? ranked.length === 1
          ? { status: "proposed", pick: ranked[0] }
          : { status: ranked.length ? "ambiguous" : "unmatched" }
        : choose(ranked);
      const sourceProperty = verdict.pick ? spec.sourceProperty(verdict.pick.obj, dest, scope) : "";
      const existing = this.incoming.get(key) || [];
      if (existing.length) {
        const identical =
          existing.length === 1 &&
          verdict.pick &&
          endpointKey(existing[0].source) === endpointKey({ path: verdict.pick.obj.path, property: sourceProperty });
        record({
          ...decision(
            endpoint,
            identical ? "already_bound" : "occupied",
            "Existing reference preserved; destination cannot be overwritten",
            identical ? existing[0] : null,
          ),
          candidates,
        });
        continue;
      }
      if (!dest.key && !explicit) {
        record({ ...decision(endpoint, "unmatched", "Destination name does not carry the scope prefix/suffix rule"), candidates });
        continue;
      }
      if (verdict.status !== "proposed") {
        const reason =
          verdict.status === "ambiguous"
            ? "Several sources match equally well; choose one"
            : candidates.length
              ? "No source matches closely enough; choose one or add a name map"
              : "No compatible source with a matching name in the rule's source folder";
        record({ ...decision(endpoint, verdict.status, reason), candidates });
        continue;
      }
      const source = { path: verdict.pick.obj.path, property: sourceProperty };
      const edge = this.makeEdge(source, endpoint, scope, sourceProperty);
      if (this.reaches(endpoint, source, proposals)) {
        record({ ...decision(endpoint, "cycle", "Proposed edge would create feedback"), candidates });
        continue;
      }
      proposals.push(edge);
      const match = { method: verdict.pick.method, score: verdict.pick.score };
      const how =
        match.method === "explicit"
          ? "Explicit choice"
          : `${methodLabel(match.method)}${match.method === "similar" ? ` (score ${match.score})` : ""}`;
      record({ ...decision(endpoint, "proposed", `${how} in explicit scope; review before export`, edge), match, candidates });
    }
  }

  planDeviceStatus(scope, proposals, decisions, destinations) {
    const device = this.object(scope.source);
    if (device.type !== "modbus.network.TCPDevice") throw new Error("Device status scope source must be a Modbus device");
    const source = { path: device.path, property: "Status" };
    for (const target of this.statusTargets(scope).sort((a, b) => comparePaths(a.path, b.path))) {
      const endpoint = { path: target.path, property: "Value" };
      const key = endpointKey(endpoint);
      if (destinations.has(key)) throw new Error("Destination occurs in overlapping scopes");
      destinations.add(key);
      const existing = this.incoming.get(key) || [];
      if (existing.length) {
        const identical = existing.length === 1 && endpointKey(existing[0].source) === endpointKey(source);
        decisions.push(
          decision(
            endpoint,
            identical ? "already_bound" : "occupied",
            "Existing reference preserved; destination cannot be overwritten",
            identical ? existing[0] : null,
          ),
        );
        continue;
      }
      const edge = this.makeEdge(source, endpoint, scope, "Status");
      if (this.reaches(endpoint, source, proposals)) {
        decisions.push(decision(endpoint, "cycle", "Proposed edge would create feedback"));
        continue;
      }
      proposals.push(edge);
      decisions.push(decision(endpoint, "proposed", "Device communication status in explicit device scope; review before export", edge));
    }
  }
}
