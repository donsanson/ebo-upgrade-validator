// Unit 08: internal variables as the hub, copy bindings from a reference object, ordered overlap.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeScope, pathText, resolve } from "../src/tools/binding-studio/domain.js";
import { readExport } from "../src/tools/binding-studio/reader.js";
import { preview, mappingFromJson, mappingToJson } from "../src/tools/binding-studio/service.js";
import { rankSuggestions } from "../src/tools/binding-studio/suggest.js";
import { exportXml, workspace } from "./binding-fixture.mjs";

const slots = (names) => names.map((n) => `<PropertyReference Name="${n}"/>`).join("");
const variable = (name, type, tab, ref) =>
  `<Variable Name="${name}" VariableReference="${ref}" ReadOnly="${ref === "No" ? 1 : 0}"><Type Value="${type}"/></Variable>`;
const TYPES =
  '<Types><ObjectType Name="udt.old" Base="tgml.TGML"><PropertyTab Name="Bindings"><PropertyGroup Name="B">' +
  slots(["PU-0102.Fail", "PU-0102.Sts", "Start Stop.SysCmd", "TT-01.Value", "TT-01.SP", "TT-01.Alm", "Unbound.Value"]) +
  '</PropertyGroup></PropertyTab></ObjectType><ObjectType Name="udt.new" Base="tgml.TGML"><PropertyTab Name="Bindings"><PropertyGroup Name="B">' +
  slots(["PU.0102.Fail", "PU-00102.Sts", "Start Stop.Value", "TT-01.Value", "TT-01.SP.Value", "TT-01.Display.AlarmState", "Other.Value"]) +
  '</PropertyGroup></PropertyTab></ObjectType><ObjectType Name="udt.fb" Base="menta.Program">' +
  '<PropertyTab Name="Inputs"><PropertyGroup Name="I">' +
  variable("TT_01_HiAlm", "system.pt.Boolean", "Inputs", "Application") +
  '</PropertyGroup></PropertyTab><PropertyTab Name="Outputs"><PropertyGroup Name="O">' +
  variable("PumpEnable", "system.pt.Boolean", "Outputs", "No") +
  variable("Valve", "system.pt.Double", "Outputs", "No") +
  "</PropertyGroup></PropertyTab></ObjectType></Types>";
const oi = (name, type, body = "") => `<OI NAME="${name}" TYPE="${type}">${body}</OI>`;
const folder = (name, body) => oi(name, "system.base.Folder", body);
const ref = (slot, object, property = "Value") => `<PI Name="${slot}"><Reference Object="${object}" Property="${property}"/></PI>`;
const APP = folder(
  "Application",
  folder(
    "Internal Variables",
    oi("PU0102_Fail", "server.point.BV") +
      oi("XI-0102", "server.point.BV") +
      oi("Sys Enable", "server.point.BV") +
      oi("TT-01", "server.point.AV") +
      oi("TT-01-SP", "server.point.AV") +
      oi("PumpEnable", "server.point.BV") +
      oi("Valve", "server.point.AV") +
      oi("Bacnet Copy", "server.point.AV"),
  ) +
    folder("Field", oi("Bacnet Copy", "bacnet.point.AnalogValue") + oi("PumpEnable", "io.point.DigitalInput")) +
    folder("Alarms", oi("TT-01_HiAlm", "alarm.OutOfRangeAlarm")) +
    folder("Programs", oi("Ctrl", "udt.fb")) +
    folder(
      "Graphics",
      oi(
        "Old",
        "udt.old",
        ref("PU-0102.Fail", "../../Internal Variables/PU0102_Fail") +
          ref("PU-0102.Sts", "../../Internal Variables/XI-0102") +
          ref("Start Stop.SysCmd", "../../Internal Variables/Sys Enable") +
          ref("TT-01.Value", "../../Internal Variables/TT-01") +
          ref("TT-01.SP", "../../Internal Variables/TT-01-SP") +
          ref("TT-01.Alm", "../../Alarms/TT-01_HiAlm", "AlarmState"),
      ) + oi("New", "udt.new", ref("TT-01.Value", "../../Internal Variables/TT-01")),
    ),
);
const A = ["Site", "Application"];
const G = [...A, "Graphics"];
const byProperty = (decisions) => Object.fromEntries(decisions.map((d) => [d.destination.property, d]));
const src = (d) => (d.binding ? `${d.binding.source.path.at(-1)}#${d.binding.source.property}` : d.status);

test("copy bindings: exact, normalized, leading zeros and element matches; alarm slots take alarms only", async () => {
  const ws = await workspace([exportXml(APP, TYPES)]);
  const d = byProperty(preview(ws, [makeScope([...G, "Old"], [...G, "New"], "copy_bindings", { matching: "similar" })]).decisions);
  assert.equal(src(d["PU.0102.Fail"]), "PU0102_Fail#Value");
  assert.equal(d["PU.0102.Fail"].match.method, "normalized");
  assert.equal(src(d["PU-00102.Sts"]), "XI-0102#Value");
  assert.equal(d["PU-00102.Sts"].match.method, "numbers");
  assert.equal(src(d["Start Stop.Value"]), "Sys Enable#Value");
  assert.equal(d["Start Stop.Value"].match.method, "element", "only with similar matching, marked for review");
  assert.equal(src(d["TT-01.SP.Value"]), "TT-01-SP#Value");
  assert.equal(src(d["TT-01.Display.AlarmState"]), "TT-01_HiAlm#AlarmState");
  assert.equal(d["TT-01.Value"].status, "already_bound");
  assert.equal(d["Other.Value"].status, "unmatched");
  // The new reference is relative to the new graphic and points at the old source.
  const r = d["PU.0102.Fail"].binding.reference;
  assert.equal(pathText(resolve([...G, "New"], r)), "/Site/Application/Internal Variables/PU0102_Fail");
});

test("copy bindings: without similar matching no element guesses; reference and new object may not overlap", async () => {
  const ws = await workspace([exportXml(APP, TYPES)]);
  const d = byProperty(preview(ws, [makeScope([...G, "Old"], [...G, "New"], "copy_bindings", { matching: "normalized" })]).decisions);
  assert.equal(d["Start Stop.Value"].status, "unmatched");
  assert.equal(d["PU-00102.Sts"].status, "unmatched", "leading zeros are a similar-mode tier");
  assert.throws(() => preview(ws, [makeScope(G, [...G, "New"], "copy_bindings")]), /must be different/);
});

test("program outputs feed internal variables; program inputs named like alarms read the alarm state", async () => {
  const ws = await workspace([exportXml(APP, TYPES)]);
  const iv = byProperty(
    preview(ws, [makeScope([...A, "Programs"], [...A, "Internal Variables"], "program_output_to_iv")]).decisions.map((x) => ({
      ...x,
      destination: { ...x.destination, property: x.destination.path.at(-1) },
    })),
  );
  assert.equal(src(iv.PumpEnable), "Ctrl#PumpEnable");
  assert.equal(src(iv.Valve), "Ctrl#Valve");
  const p = byProperty(preview(ws, [makeScope(A, [...A, "Programs"], "point_to_program", { matching: "normalized" })]).decisions);
  assert.equal(src(p.TT_01_HiAlm), "TT-01_HiAlm#BasicEvaluationState");
});

test("overlapping rules: a later rule only decides what an earlier one left open", async () => {
  const ws = await workspace([exportXml(APP, TYPES)]);
  const IV = [...A, "Internal Variables"];
  const scopes = [makeScope([...A, "Programs"], IV, "program_output_to_iv"), makeScope([...A, "Field"], IV, "point_to_iv")];
  const { decisions } = preview(ws, scopes);
  const by = Object.fromEntries(decisions.map((x) => [x.destination.path.at(-1), x]));
  assert.equal(decisions.length, new Set(decisions.map((x) => pathText(x.destination.path))).size, "one decision per destination");
  assert.equal(src(by.PumpEnable), "Ctrl#PumpEnable", "decided by the first rule, not replaced");
  assert.equal(by.PumpEnable.rule, 0);
  assert.equal(src(by["Bacnet Copy"]), "Bacnet Copy#Value", "left open by the first rule, decided by the second");
  assert.equal(by["Bacnet Copy"].rule, 1);
});

test("an explicit choice can name the property: /path#Property", async () => {
  const ws = await workspace([exportXml(APP, TYPES)]);
  const base = makeScope([...G, "Old"], [...G, "New"], "copy_bindings", { matching: "exact" });
  const chosen = { ...base, name_map: [["Other.Value", "/Site/Application/Internal Variables/TT-01-SP#Value"]] };
  const d = byProperty(preview(ws, mappingFromJson(mappingToJson([chosen]))).decisions);
  assert.equal(src(d["Other.Value"]), "TT-01-SP#Value");
  assert.equal(d["Other.Value"].match.method, "explicit");
});

test("suggestions: a copy rule from the bound graphic that shares the most slot names", async () => {
  const ws = await workspace([exportXml(APP, TYPES)]);
  const copy = rankSuggestions(ws.project).filter((s) => s.scope.scenario === "copy_bindings");
  assert.deepEqual(
    copy.map((s) => [pathText(s.scope.source), pathText(s.scope.destination)]),
    [["/Site/Application/Graphics/Old", "/Site/Application/Graphics/New"]],
  );
});

test("export location is found in passes, and relative references cannot leave their server", async () => {
  // The graphics folder alone, one graphic alone, and the Application export with both.
  const graphics = exportXml(folder("Graphics", oi("Old", "udt.old") + oi("New", "udt.new")), TYPES);
  const single = exportXml(oi("New", "udt.new", ref("TT-01.Value", "../../Internal Variables/TT-01")), TYPES);
  const ws = await workspace([exportXml(APP, TYPES), graphics, single], ["app.xml", "graphics.xml", "new.xml"]);
  assert.deepEqual(
    ws.files.map((f) => pathText(f.doc.location)),
    ["/Site", "/Site/Application", "/Site/Application/Graphics"],
  );
  const alone = readExport(single, { id: "x", name: "x", digest: "x" });
  assert.equal(alone.bindings.length, 0);
  assert.equal(alone.unresolved.length, 1, "../../ from /Site/New would leave the server");
});

test("every workflow has a label and appears in exactly one section of the workflow list", async () => {
  const { SCENARIOS } = await import("../src/tools/binding-studio/planner.js");
  const { SCENARIO_LABELS, WORKFLOW_SECTIONS } = await import("../src/tools/binding-studio/labels.js");
  const listed = WORKFLOW_SECTIONS.flatMap((s) => s.scenarios);
  assert.deepEqual([...listed].sort(), [...SCENARIOS].sort());
  for (const k of SCENARIOS) assert.ok(SCENARIO_LABELS[k]?.label, k);
});
