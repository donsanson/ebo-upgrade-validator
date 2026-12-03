// The "Database Validation Check List" used to sign off an upgrade, evaluated
// automatically from the comparison result.
//
// Each item is data: { no, group, text, evaluate(ctx) }. To add or change a
// criterion, edit CHECKLIST below; the UI and the Excel report pick it up.

import { sevRank } from "../../core/util.js";

export const STATUS = Object.freeze({ OK: "OK", NOK: "NOK", NA: "N/A", SITE: "Site test" });

const isIssue = (sev, floor = "Medium") => sevRank(sev) <= sevRank(floor);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const leaf = (p) =>
  String(p || "")
    .split("/")
    .filter(Boolean)
    .pop() || p;
const SERVER_MEMBER = /^\/[^/]+\/Servers\/[^/]+$/;

function context(result) {
  const app = (r) => r.category !== "System";
  const objects = result.objects.filter(app);
  const props = result.properties.filter(app);
  const bindings = result.bindings.filter(app);
  const byCat = (rows, ...cats) => rows.filter((r) => cats.includes(r.category));
  const objCounts = (...cats) => {
    const rows = byCat(objects, ...cats);
    return {
      before: rows.filter((r) => r.status !== "Only in new").length,
      after: rows.filter((r) => r.status !== "Missing in new").length,
      missing: rows.filter((r) => r.status === "Missing in new"),
      added: rows.filter((r) => r.status === "Only in new"),
      changed: rows.filter((r) => ["Type changed", "Moved", "Description changed"].includes(r.status) && isIssue(r.severity)),
      rows,
    };
  };
  // Configuration settings: not live values, not variables, not forcing.
  const settings = (...cats) => byCat(props, ...cats).filter((p) => !p.live && p.cls !== "Variable" && !p.property.endsWith("[Forced]"));
  const settingIssues = (...cats) => settings(...cats).filter((p) => isIssue(p.severity));
  const forced = (...cats) => byCat(props, ...cats).filter((p) => p.property.endsWith("[Forced]") && !/not forced|n\/a/.test(p.newValue));
  const server = (name) => result.properties.find((p) => p.category === "Server" && p.property === name);
  const fullPath = server("FullPath");
  const leftEnterprise = !!fullPath && SERVER_MEMBER.test(fullPath.oldValue) && !SERVER_MEMBER.test(fullPath.newValue);
  const modbusPaths = new Set(byCat(objects, "Modbus").map((r) => r.newPath || r.path));
  return {
    result,
    objects,
    props,
    bindings,
    byCat,
    objCounts,
    settings,
    settingIssues,
    forced,
    server,
    fullPath,
    leftEnterprise,
    modbusPaths,
  };
}

const bindingProblems = (rows) => rows.filter((b) => b.status === "Missing in new" || b.status === "Source changed");
const ioBinding = (b) => b.subject.startsWith("/IO Bus") || /(^|\n)\/IO Bus\//.test(b.oldSource);
const describe = (rows, fmt, max = 25) =>
  rows
    .slice(0, max)
    .map(fmt)
    .concat(rows.length > max ? [`… and ${rows.length - max} more`] : []);
const propLine = (p) => `${p.path} · ${p.label || p.property}: ${p.oldValue} → ${p.newValue}`;
const bindLine = (b) => `${b.subject} · ${b.property}: ${b.oldSource || "(none)"} → ${b.newSource || "(none)"} [${b.status}]`;

function modbusItem(ctx, filterProps, what) {
  const c = ctx.objCounts("Modbus");
  if (!c.before && !c.after)
    return {
      status: STATUS.NA,
      remark: "No Modbus interface or Modbus devices on this server, before or after the upgrade.",
      evidence: [],
    };
  const rows = ctx.byCat(ctx.props, "Modbus").filter(filterProps);
  const bad = rows.filter((p) => isIssue(p.severity));
  const status = bad.length || c.missing.length ? STATUS.NOK : STATUS.OK;
  return {
    status,
    remark:
      `${what}: ${plural(rows.length, "setting")} compared, ${bad.length} different` +
      (c.missing.length ? `; ${plural(c.missing.length, "Modbus object")} missing.` : "."),
    evidence: [...describe(c.missing, (r) => `Missing: ${r.path}`), ...describe(bad, propLine)],
    filter: { tab: "properties", category: "Modbus" },
  };
}

export const CHECKLIST = [
  {
    no: 1,
    group: "AS-P",
    text: "Make sure that AS-P configurations and basic settings are same",
    evaluate(ctx) {
      const time = ctx.result.properties.filter((p) => p.path.startsWith("/System/Time Settings") && p.property !== "SynchSource");
      const timeBad = time.filter((p) => p.status !== "Match");
      const net = ["DefaultGW", "SubnetMask", "IPAddress", "IPDNSAddress"].map((k) => ctx.server(k)).filter(Boolean);
      const netLost = net.filter((p) => p.oldValue && !/^(\(n\/a\)|<empty>|<null>|)$/.test(p.oldValue) && p.status !== "Match");
      const typeRow = ctx.result.objects.find((r) => r.path === "/");
      const open = [];
      if (ctx.leftEnterprise)
        open.push(
          `server is now standalone ${ctx.fullPath.newValue} (was ${ctx.fullPath.oldValue}): re-attach it to the Enterprise Server`,
        );
      if (netLost.length)
        open.push(
          `${netLost.map((p) => `${p.label || p.property} ${p.oldValue}`).join(", ")} not in the new database: confirm on the controller`,
        );
      if (timeBad.length) open.push(`time settings differ (${timeBad.map((p) => p.property).join(", ")})`);
      const hw =
        typeRow && typeRow.oldType !== typeRow.newType
          ? ` Hardware ${typeRow.oldType.replace("server.", "")} → ${typeRow.newType.replace("server.", "")}.`
          : "";
      return {
        status: open.length ? STATUS.NOK : STATUS.OK,
        remark:
          `Version ${ctx.result.old.revision} → ${ctx.result.new.revision}.${hw} Time zone / NTP ${timeBad.length ? "differ" : "identical"}.` +
          (open.length ? ` OPEN: ${open.join("; ")}.` : ""),
        evidence: [
          ...time.map((p) => `${leaf(p.path)} · ${p.property}: ${p.oldValue} → ${p.newValue}`),
          ...net.map((p) => `Server · ${p.label || p.property}: ${p.oldValue} → ${p.newValue}`),
          ...(ctx.fullPath ? [`Server path: ${ctx.fullPath.oldValue} → ${ctx.fullPath.newValue}`] : []),
        ],
        filter: { tab: "properties", category: "Server" },
      };
    },
  },
  {
    no: 2,
    group: "AS-P",
    text: "Folder structure should be same as per the previous backup",
    evaluate(ctx) {
      const c = ctx.objCounts("Folders");
      return {
        status: c.missing.length ? STATUS.NOK : STATUS.OK,
        remark:
          `${c.before} → ${c.after} folders; ${c.missing.length} missing` +
          (c.added.length ? `, ${c.added.length} added after the upgrade.` : "."),
        evidence: [...describe(c.missing, (r) => `Missing: ${r.path}`), ...describe(c.added, (r) => `Added: ${r.newPath}`)],
        filter: { tab: "objects", category: "Folders" },
      };
    },
  },
  {
    no: 3,
    group: "IO Bus",
    text: "Modules model names are same",
    evaluate(ctx) {
      const mods = ctx.objCounts("IO Modules").rows.filter((r) => (r.path || r.newPath) !== "/IO Bus");
      const bad = mods.filter((r) => r.status !== "Match" && r.status !== "Description changed");
      const models = new Map();
      for (const r of mods) {
        const m = r.newTypeDisplay || r.oldTypeDisplay || r.newType;
        models.set(m, (models.get(m) || 0) + 1);
      }
      return {
        status: bad.length ? STATUS.NOK : mods.length ? STATUS.OK : STATUS.NA,
        remark: mods.length
          ? `${plural(mods.length, "IO module")}: ${[...models].map(([m, n]) => (n > 1 ? `${m} ×${n}` : m)).join(", ")}.` +
            (bad.length ? ` ${bad.length} changed or missing.` : " Same models before and after.")
          : "No IO modules on this server.",
        evidence: mods.map(
          (r) =>
            `${leaf(r.path || r.newPath)}: ${r.oldTypeDisplay || r.oldType || "(none)"} → ${r.newTypeDisplay || r.newType || "(none)"} [${r.status}]`,
        ),
        filter: { tab: "objects", category: "IO Modules" },
      };
    },
  },
  {
    no: 4,
    group: "IO Bus",
    text: "All IO module slot assignment",
    evaluate(ctx) {
      const slots = ctx.byCat(ctx.props, "IO Modules").filter((p) => /^(ModuleID|Slot|SlotNumber|Address)$/i.test(p.property));
      const bad = slots.filter((p) => p.status !== "Match");
      return {
        status: bad.length ? STATUS.NOK : slots.length ? STATUS.OK : STATUS.NA,
        remark: slots.length
          ? `${plural(slots.length, "module slot")} compared, ${bad.length} different: ${slots.map((p) => `${leaf(p.path)}=${p.newValue}`).join(", ")}.`
          : "No IO module slot assignments on this server.",
        evidence: slots.map((p) => `${leaf(p.path)} · ${p.property}: ${p.oldValue} → ${p.newValue}`),
        filter: { tab: "properties", category: "IO Modules", query: "ModuleID" },
      };
    },
  },
  {
    no: 5,
    group: "IO Bus",
    text: "Cross check all points configuration with previous backup.",
    evaluate(ctx) {
      const c = ctx.objCounts("IO Points");
      const s = ctx.settings("IO Points"),
        bad = ctx.settingIssues("IO Points"),
        f = ctx.forced("IO Points");
      return {
        status: bad.length || c.missing.length || c.changed.length ? STATUS.NOK : c.before ? STATUS.OK : STATUS.NA,
        remark:
          `${c.before} → ${c.after} IO points, ${c.missing.length} missing. Channel, ranges, units, description: ${plural(s.length, "setting")} compared, ${bad.length} different.` +
          (f.length
            ? ` Forced: ${f.map((p) => `${leaf(p.path)}=${p.newValue}${p.status === "Match" ? " (also before)" : " (NEW)"}`).join(", ")}.`
            : ""),
        evidence: [...describe(c.missing, (r) => `Missing: ${r.path}`), ...describe(bad, propLine), ...f.map(propLine)],
        filter: { tab: "io" },
      };
    },
  },
  {
    no: 6,
    group: "IO Bus",
    text: "All bindings IO Bus",
    evaluate(ctx) {
      const io = ctx.bindings.filter(ioBinding);
      const before = io.filter((b) => b.oldSource),
        bad = bindingProblems(io);
      return {
        status: bad.length ? STATUS.NOK : before.length ? STATUS.OK : STATUS.NA,
        remark: `${before.length - bad.length}/${before.length} IO bus bindings kept; ${bad.length} lost or re-pointed.`,
        evidence: describe(bad, bindLine),
        filter: { tab: "bindings", query: "/IO Bus" },
      };
    },
  },
  {
    no: 7,
    group: "Alarms",
    text: "All alarms count and configurations",
    evaluate(ctx) {
      const c = ctx.objCounts("Alarms");
      const s = ctx.settings("Alarms"),
        bad = ctx.settingIssues("Alarms");
      const disabled = ctx.byCat(ctx.props, "Alarms").filter((p) => p.property === "DisabledByConfiguration" && /^True/.test(p.newValue));
      return {
        status: bad.length || c.missing.length ? STATUS.NOK : c.before ? STATUS.OK : STATUS.NA,
        remark:
          `${c.before} → ${c.after} alarms, ${c.missing.length} missing. Monitored point, limits, delays, messages: ${plural(s.length, "setting")} compared, ${bad.length} different.` +
          (disabled.length
            ? ` ${plural(disabled.length, "alarm")} disabled${disabled.every((p) => p.status === "Match") ? " (same as before)" : ""}.`
            : ""),
        evidence: [...describe(c.missing, (r) => `Missing: ${r.path}`), ...describe(bad, propLine)],
        filter: { tab: "properties", category: "Alarms" },
      };
    },
  },
  {
    no: 8,
    group: "Program",
    text: "Ensure all programs and bindings",
    evaluate(ctx) {
      const progs = ctx.result.programs.filter((p) => p.category === "Function Block Programs" || p.category === "Script Programs");
      const bad = progs.filter((p) => p.status !== "Identical");
      const pb = ctx.byCat(ctx.bindings, "Function Block Programs", "Script Programs");
      const before = pb.filter((b) => b.oldSource),
        badB = bindingProblems(pb);
      const fb = progs.filter((p) => p.category === "Function Block Programs").length;
      return {
        status: bad.length || badB.length ? STATUS.NOK : progs.length ? STATUS.OK : STATUS.NA,
        remark: `${plural(fb, "function block program")} and ${plural(progs.length - fb, "script program")}: ${progs.length - bad.length} identical, ${bad.length} different/missing. ${before.length - badB.length}/${before.length} program bindings kept.`,
        evidence: [
          ...progs.map((p) => `${p.path}: ${p.status}${p.details ? ` (${p.details.split("\n")[0]})` : ""}`).slice(0, 60),
          ...describe(badB, bindLine),
        ],
        filter: { tab: "programs" },
      };
    },
  },
  {
    no: 9,
    group: "Program",
    text: "Simulate programs and verify the working",
    evaluate(ctx) {
      const progs = ctx.result.programs.filter((p) => p.category === "Function Block Programs" || p.category === "Script Programs");
      return {
        status: progs.length ? STATUS.SITE : STATUS.NA,
        remark: progs.length
          ? "Cannot be proven from a backup. Program code is compared above; run the functional test on the live controller (force inputs, check outputs and alarms)."
          : "No programs on this server.",
        evidence: [],
      };
    },
  },
  {
    no: 10,
    group: "Internal Variables",
    text: "Ensure variables type and folder structure with respect to the systems",
    evaluate(ctx) {
      const c = ctx.objCounts("Values");
      const types = new Map();
      for (const r of c.rows)
        if (r.status !== "Missing in new") {
          const t = (r.newType || "").split(".").pop();
          types.set(t, (types.get(t) || 0) + 1);
        }
      const folders = new Set(c.rows.map((r) => (r.newPath || r.path).split("/").slice(0, -1).join("/")));
      return {
        status: c.missing.length || c.changed.length ? STATUS.NOK : c.before ? STATUS.OK : STATUS.NA,
        remark: `${c.before} → ${c.after} variables in ${plural(folders.size, "folder")} (${[...types].map(([t, n]) => `${t} ${n}`).join(", ")}). ${c.missing.length} missing, ${c.changed.length} with a changed type, folder or description.`,
        evidence: [
          ...describe(c.missing, (r) => `Missing: ${r.path}`),
          ...describe(c.changed, (r) => `${r.path}: ${r.status} (${r.notes || `${r.oldType} → ${r.newType}`})`),
        ],
        filter: { tab: "objects", category: "Values" },
      };
    },
  },
  {
    no: 11,
    group: "Internal Variables",
    text: "All variables are properly binded",
    evaluate(ctx) {
      const vb = ctx.byCat(ctx.bindings, "Values");
      const before = vb.filter((b) => b.oldSource),
        bad = bindingProblems(vb);
      const unresolved = vb.filter((b) => /unresolved/i.test(b.status) || /does not resolve/i.test(b.notes));
      const f = ctx.forced("Values"),
        newForced = f.filter((p) => p.status !== "Match");
      const points = ctx.result.points.filter((p) => p.category === "Values" && p.status !== "Missing in new");
      const unbound = points.filter((p) => !p.bindingsAfter && !p.readByAfter);
      return {
        status: bad.length || unresolved.length || newForced.length ? STATUS.NOK : before.length ? STATUS.OK : STATUS.NA,
        remark:
          `${before.length - bad.length}/${before.length} variable bindings kept, ${unresolved.length} unresolved.` +
          (newForced.length ? ` OPEN: newly forced ${newForced.map((p) => `${leaf(p.path)}=${p.newValue}`).join(", ")}.` : "") +
          (f.length - newForced.length
            ? ` Forced before and after: ${f
                .filter((p) => p.status === "Match")
                .map((p) => `${leaf(p.path)}=${p.newValue}`)
                .join(", ")}.`
            : "") +
          (unbound.length
            ? ` ${plural(unbound.length, "variable")} with no binding in or out (entered values): ${unbound
                .slice(0, 8)
                .map((p) => p.path.split("/").slice(-2).join("/"))
                .join(", ")}${unbound.length > 8 ? "…" : ""}.`
            : ""),
        evidence: [
          ...describe(bad, bindLine),
          ...describe(unresolved, bindLine),
          ...f.map(propLine),
          ...describe(unbound, (p) => `No binding: ${p.path}`),
        ],
        filter: { tab: "points", category: "Values" },
      };
    },
  },
  {
    no: 12,
    group: "Trend Log",
    text: "Trendlog  count and configuration",
    evaluate(ctx) {
      const c = ctx.objCounts("Trend Logs"),
        ch = ctx.objCounts("Trend Charts");
      const s = ctx.settings("Trend Logs", "Trend Charts"),
        bad = ctx.settingIssues("Trend Logs", "Trend Charts");
      const disabled = ctx.byCat(ctx.props, "Trend Logs").filter((p) => p.property === "Enabled" && /^False/.test(p.newValue));
      return {
        status: bad.length || c.missing.length || ch.missing.length ? STATUS.NOK : c.before ? STATUS.OK : STATUS.NA,
        remark: `${c.before} → ${c.after} trend logs, ${c.missing.length} missing; ${ch.before} → ${ch.after} trend chart objects. Logged point, interval, size: ${plural(s.length, "setting")} compared, ${bad.length} different. ${disabled.length ? `${disabled.length} disabled.` : "All enabled."}`,
        evidence: [...describe([...c.missing, ...ch.missing], (r) => `Missing: ${r.path}`), ...describe(bad, propLine)],
        filter: { tab: "properties", category: "Trend Logs" },
      };
    },
  },
  {
    no: 13,
    group: "Modbus Interface",
    text: "Check Modbus Interface configuration",
    evaluate: (ctx) => modbusItem(ctx, (p) => !p.live, "Modbus interface, devices and points"),
  },
  {
    no: 14,
    group: "Modbus Interface",
    text: "For Modbus TCP device check the ip address and ip port",
    evaluate: (ctx) => modbusItem(ctx, (p) => /(^|\.)(IP)?Address$|IPAddress|Port/i.test(p.property), "IP address and port"),
  },
  {
    no: 15,
    group: "Modbus Interface",
    text: "Check the points register number, bitmask, gain, eng. Unit",
    evaluate: (ctx) =>
      modbusItem(
        ctx,
        (p) => /Register|BitMask|Gain|Offset|Unit|DataType|Scale/i.test(p.property) || p.oldUnit !== p.newUnit,
        "Register number, bitmask, gain and units",
      ),
  },
  {
    no: 16,
    group: "Modbus Interface",
    text: "Device id given to all the modbus devices",
    evaluate: (ctx) => modbusItem(ctx, (p) => /Slave|DeviceId|DeviceAddress|UnitId|StationAddress/i.test(p.property), "Device / slave IDs"),
  },
  {
    no: 17,
    group: "Modbus Interface",
    text: "check the bindings with internal variables",
    evaluate(ctx) {
      if (!ctx.modbusPaths.size) return { status: STATUS.NA, remark: "No Modbus devices on this server.", evidence: [] };
      const touches = (b) =>
        ctx.modbusPaths.has(b.subject) || [...ctx.modbusPaths].some((p) => (b.oldSource + "\n" + b.newSource).includes(p));
      const mb = ctx.bindings.filter(touches),
        bad = bindingProblems(mb);
      return {
        status: bad.length ? STATUS.NOK : STATUS.OK,
        remark: `${mb.filter((b) => b.oldSource).length - bad.length}/${mb.filter((b) => b.oldSource).length} Modbus bindings kept.`,
        evidence: describe(bad, bindLine),
        filter: { tab: "bindings", category: "Modbus" },
      };
    },
  },
  {
    no: 18,
    group: "Others",
    text: "Check the binding diagnostics and resolve all",
    evaluate(ctx) {
      const lost = ctx.bindings.filter((b) => b.status === "Missing in new");
      const unresolved = ctx.bindings.filter(
        (b) => /unresolved/i.test(b.status) || /does not resolve|unresolved before and after/i.test(b.notes),
      );
      const refs = ctx.result.references.filter(
        (r) => r.category !== "System" && /unresolved/i.test(r.status) && r.status !== "Resolved after upgrade",
      );
      const external = ctx.bindings.filter((b) => /another server/.test(b.notes));
      const servers = new Map();
      for (const b of external)
        for (const m of (b.newSource || b.oldSource).matchAll(/\[([^\]]+)\]/g)) servers.set(m[1], (servers.get(m[1]) || 0) + 1);
      const externalOpen = ctx.leftEnterprise && external.length;
      const parts = [`${lost.length} bindings lost in the upgrade.`];
      if (unresolved.length)
        parts.push(
          `${plural(unresolved.length, "binding")} point to objects that do not exist (${[...new Set(unresolved.map((b) => leaf(b.subject)))].slice(0, 6).join(", ")}).`,
        );
      if (external.length)
        parts.push(
          `${plural(external.length, "binding")} read from other servers (${[...servers].map(([s, n]) => `${s} ${n}`).join(", ")})${externalOpen ? ": they resolve only after re-attaching to the Enterprise Server" : ""}.`,
        );
      return {
        status: lost.length || unresolved.length || refs.length || externalOpen ? STATUS.NOK : STATUS.OK,
        remark: parts.join(" ") + (unresolved.length || externalOpen ? " Re-check Bindings Diagnostics on the live server." : ""),
        evidence: [
          ...describe(unresolved, bindLine),
          ...describe(refs, (r) => `Unresolved reference: ${r.path} [${r.status}]`),
          ...describe(external, bindLine),
        ],
        filter: { tab: "bindings", query: "" },
      };
    },
  },
];

/** Checks the template doesn't list but an upgrade sign-off needs. */
export const ADDITIONAL = [
  {
    no: "A1",
    group: "Additional",
    text: "Graphics present and unchanged",
    evaluate(ctx) {
      const g = ctx.result.programs.filter((p) => p.category === "Graphics" && p.status !== "Only in new");
      const bad = g.filter((p) => p.status !== "Identical");
      return {
        status: bad.length ? STATUS.NOK : g.length ? STATUS.OK : STATUS.NA,
        remark: `${g.length - bad.length}/${g.length} graphics identical.`,
        evidence: bad.map((p) => `${p.path}: ${p.status}`),
        filter: { tab: "programs", category: "Graphics" },
      };
    },
  },
  {
    no: "A2",
    group: "Additional",
    text: "BACnet interface and devices",
    evaluate(ctx) {
      const c = ctx.objCounts("BACnet");
      if (!c.before && !c.after) return { status: STATUS.NA, remark: "No BACnet interface objects on this server.", evidence: [] };
      const s = ctx.settings("BACnet"),
        bad = ctx.settingIssues("BACnet").filter((p) => p.oldSource !== "default");
      return {
        status: bad.length || c.missing.length ? STATUS.NOK : STATUS.OK,
        remark: `${c.before} → ${c.after} BACnet objects, ${c.missing.length} missing; ${plural(s.length, "setting")} compared, ${bad.length} configured settings different (properties new in this version are not counted).`,
        evidence: [...describe(c.missing, (r) => `Missing: ${r.path}`), ...describe(bad, propLine)],
        filter: { tab: "properties", category: "BACnet" },
      };
    },
  },
  {
    no: "A3",
    group: "Additional",
    text: "Entered setpoints (values not written by a binding)",
    evaluate(ctx) {
      const sp = ctx
        .byCat(ctx.props, "Values")
        .filter((p) => p.property === "Value" && !p.bound && p.oldSource !== "default" && !/^(<null>|<empty>)$/.test(p.oldValue));
      const bad = sp.filter((p) => p.status !== "Match");
      return {
        status: bad.length ? STATUS.NOK : sp.length ? STATUS.OK : STATUS.NA,
        remark: `${sp.length - bad.length}/${sp.length} entered values identical.`,
        evidence: describe(bad, propLine),
        filter: { tab: "points", category: "Values" },
      };
    },
  },
  {
    no: "A4",
    group: "Additional",
    text: "Engineering added after the upgrade",
    evaluate(ctx) {
      const added = ctx.objects.filter((r) => r.status === "Only in new" && r.category !== "Folders" && !/Folder$/.test(r.newType));
      return {
        status: added.length ? STATUS.NOK : STATUS.OK,
        remark: added.length
          ? `${plural(added.length, "object")} exist only in the new database: review that they are intended.`
          : "Nothing was added after the upgrade.",
        evidence: describe(added, (r) => `${r.category}: ${r.newPath}`),
        filter: { tab: "objects" },
      };
    },
  },
];

/**
 * @returns {{server: string, items: Array, summary: Record<string, number>}}
 */
export function buildChecklist(result) {
  const ctx = context(result);
  const run = (def) => {
    try {
      return { no: def.no, group: def.group, text: def.text, filter: null, evidence: [], ...def.evaluate(ctx) };
    } catch (e) {
      return {
        no: def.no,
        group: def.group,
        text: def.text,
        status: STATUS.NOK,
        remark: `Check could not be evaluated: ${e.message}`,
        evidence: [],
        filter: null,
      };
    }
  };
  const items = CHECKLIST.map(run);
  const additional = ADDITIONAL.map(run);
  const summary = { OK: 0, NOK: 0, "N/A": 0, "Site test": 0 };
  for (const i of [...items, ...additional]) summary[i.status]++;
  return { server: result.new.serverName || result.old.serverName || "", items, additional, summary };
}
