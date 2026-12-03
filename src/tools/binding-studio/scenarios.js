// Application binding workflows beyond Modbus (unit 07), as data. Each scenario says which
// destination endpoints a rule covers, which objects may feed them, and what name to match.
// The generic planner (planner.js) applies the same safety rules to all of them.
//
// Adding a workflow: add an entry here, a label in labels.js, and a test.

import { isUnder } from "./domain.js";
import { stripAffix } from "./matching.js";

const WRAPPERS = new Set(["modbus.point.ModbusRegisterGroup", "modbus.point.BitmaskOutputRegister"]);
const PROGRAM_BASES = new Set(["menta.Program", "menta.Module", "script.Program"]);
export const ALARM_SUFFIXES = Object.freeze(["_HiHiAlm", "_LoLoAlm", "_HiAlm", "_LoAlm", "_Alarm", "_Alm", "_Flt"]);

/** A point whose Value other objects read. */
export function isValuePoint(type) {
  if (type.startsWith("server.point.") || type.startsWith("io.point.")) return true;
  if (type.startsWith("modbus.point.")) return !WRAPPERS.has(type);
  return /^bacnet\.(.*\.)?point\./.test(type);
}

/** analog | binary | multistate, from the type name. */
export function signalKind(type) {
  if (/(\.BV$|Binary|Digital|Supervised|\.digital\.)/.test(type)) return "binary";
  if (/(\.MV$|MultiState|multistate)/.test(type)) return "multistate";
  return "analog";
}

const isIoInput = (t) => t.startsWith("io.point.") && !t.includes("Output");
const isIoOutput = (t) => t.startsWith("io.point.") && t.includes("Output");
const isVariable = (t) => /^server\.point\.(AV|BV|MV)$/.test(t);
const last = (path) => path[path.length - 1];
/** Folder names between the rule's container and the object: the "equipment" words of a name. */
const contextOf = (path, container) => path.slice(container.length, -1);
const under = (project, container, test) =>
  [...project.objects.values()].filter((o) => isUnder(o.path, container) && o.path.length > container.length && test(o));
const stripAlarmSuffix = (name) => {
  for (const s of ALARM_SUFFIXES) if (name.length > s.length && name.endsWith(s)) return name.slice(0, -s.length);
  return name;
};

/** Does this alarm watch its source's Reliability? Rule setting, else EnumerationAlarm named "*_Flt". */
function reliability(alarm, scope) {
  if (scope.source_property && scope.source_property !== "auto") return scope.source_property === "Reliability";
  return alarm.type === "alarm.EnumerationAlarm" && last(alarm.path).endsWith("_Flt");
}

/** Graphic slot -> what it wants: "X.Value" -> point X; "X.Display[.n].AlarmState[n]" -> alarm of X. */
export function parseGraphicSlot(slot) {
  const alarm = /^(.*?)(?:\.Display(?:\.\d+)?)?\.AlarmState\d*$/.exec(slot);
  if (alarm && alarm[1]) return { key: alarm[1], alarm: true, property: "AlarmState" };
  if (slot.endsWith(".Value")) return { key: slot.slice(0, -6), alarm: false, property: "Value" };
  return { key: slot, alarm: false, property: "Value" };
}

/**
 * Each scenario:
 *   destinations(project, scope) -> [{ endpoint, label, key, context, accepts(sourceObj) }]
 *     label: the name an explicit map refers to; key: the name to match (affix rule applied)
 *   sources(project, scope, dest) -> candidate objects
 *   candidateName(obj, scope, dest) -> name compared with the key
 *   sourceProperty(obj, dest, scope) -> property the reference reads
 */
export const GENERIC = Object.freeze({
  io_to_iv: {
    destinations: (project, scope) =>
      under(project, scope.destination, (o) => isVariable(o.type)).map((o) => ({
        endpoint: { path: o.path, property: "Value" },
        label: last(o.path),
        key: stripAffix(last(o.path), scope.dest_prefix, scope.dest_suffix),
        context: contextOf(o.path, scope.destination),
        accepts: (s) => signalKind(s.type) === signalKind(o.type),
      })),
    sources: (project, scope) => under(project, scope.source, (o) => isIoInput(o.type)),
    candidateName: (obj, scope) => stripAffix(last(obj.path), scope.source_prefix, scope.source_suffix),
    sourceProperty: () => "Value",
  },
  iv_to_io_output: {
    destinations: (project, scope) =>
      under(project, scope.destination, (o) => isIoOutput(o.type)).map((o) => ({
        endpoint: { path: o.path, property: "Value" },
        label: last(o.path),
        key: stripAffix(last(o.path), scope.dest_prefix, scope.dest_suffix),
        context: contextOf(o.path, scope.destination),
        accepts: (s) => signalKind(s.type) === signalKind(o.type),
      })),
    sources: (project, scope) => under(project, scope.source, (o) => isVariable(o.type)),
    candidateName: (obj, scope) => stripAffix(last(obj.path), scope.source_prefix, scope.source_suffix),
    sourceProperty: () => "Value",
  },
  point_to_alarm: {
    destinations: (project, scope) =>
      under(project, scope.destination, (o) => o.type.startsWith("alarm.") && o.type !== "alarm.categories.Category").map((o) => ({
        endpoint: { path: o.path, property: "MonitoredVariable" },
        label: last(o.path),
        key:
          scope.dest_prefix || scope.dest_suffix
            ? stripAffix(last(o.path), scope.dest_prefix, scope.dest_suffix)
            : stripAlarmSuffix(last(o.path)),
        context: contextOf(o.path, scope.destination),
        alarmType: o.type,
        // Fault alarms read Reliability, which only IO points report.
        accepts: (s) => (reliability(o, scope) ? s.type.startsWith("io.point.") : true),
      })),
    sources: (project, scope) => under(project, scope.source, (o) => isValuePoint(o.type)),
    candidateName: (obj, scope) => stripAffix(last(obj.path), scope.source_prefix, scope.source_suffix),
    // Fault alarms (EnumerationAlarm "_Flt") watch the IO point's Reliability in the evidence.
    sourceProperty: (obj, dest, scope) =>
      reliability({ type: dest.alarmType, path: dest.endpoint.path }, scope) ? "Reliability" : "Value",
  },
  point_to_trend: {
    destinations: (project, scope) =>
      under(project, scope.destination, (o) => o.type === "trend.TLog").map((o) => ({
        endpoint: { path: o.path, property: "LogPoint" },
        label: last(o.path),
        key: stripAffix(last(o.path), scope.dest_prefix, scope.dest_suffix),
        context: contextOf(o.path, scope.destination),
        accepts: () => true,
      })),
    sources: (project, scope) => under(project, scope.source, (o) => isValuePoint(o.type)),
    candidateName: (obj, scope) => stripAffix(last(obj.path), scope.source_prefix, scope.source_suffix),
    sourceProperty: () => "Value",
  },
  point_to_program: {
    destinations: (project, scope) =>
      under(project, scope.destination, (o) => PROGRAM_BASES.has(project.types.get(o.type)?.base)).flatMap((o) =>
        project.types
          .get(o.type)
          .slots.filter((s) => s.kind === "Variable" && s.variableReference === "Application")
          .map((slot) => ({
            endpoint: { path: o.path, property: slot.name },
            label: slot.name,
            key: stripAffix(slot.name, scope.dest_prefix, scope.dest_suffix),
            context: [...contextOf(o.path, scope.destination), last(o.path)],
            accepts: (s) =>
              slot.dataType === "system.pt.Boolean"
                ? signalKind(s.type) === "binary"
                : /Double|Float|Integer|Long/.test(slot.dataType)
                  ? signalKind(s.type) !== "binary"
                  : true,
          })),
      ),
    sources: (project, scope) => under(project, scope.source, (o) => isValuePoint(o.type)),
    candidateName: (obj, scope) => stripAffix(last(obj.path), scope.source_prefix, scope.source_suffix),
    sourceProperty: () => "Value",
  },
  point_to_graphic: {
    destinations: (project, scope) =>
      under(project, scope.destination, (o) => project.types.get(o.type)?.base === "tgml.TGML").flatMap((o) =>
        project.types
          .get(o.type)
          .slots.filter((s) => s.kind === "PropertyReference")
          .map((slot) => {
            const want = parseGraphicSlot(slot.name);
            return {
              endpoint: { path: o.path, property: slot.name },
              label: slot.name,
              key: stripAffix(want.key, scope.dest_prefix, scope.dest_suffix),
              context: [...contextOf(o.path, scope.destination), last(o.path)],
              wantsAlarm: want.alarm,
              property: want.property,
              accepts: (s) => (want.alarm ? s.type.startsWith("alarm.") && s.type !== "alarm.categories.Category" : isValuePoint(s.type)),
            };
          }),
      ),
    sources: (project, scope) =>
      under(project, scope.source, (o) => isValuePoint(o.type) || (o.type.startsWith("alarm.") && o.type !== "alarm.categories.Category")),
    candidateName: (obj, scope, dest) => {
      const name = stripAffix(last(obj.path), scope.source_prefix, scope.source_suffix);
      return name && dest?.wantsAlarm ? stripAlarmSuffix(name) : name;
    },
    sourceProperty: (obj, dest) => dest.property,
  },
});
