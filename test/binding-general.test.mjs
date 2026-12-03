// Unit 07: application workflows beyond Modbus, export location, similar-name matching.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeScope, endpointKey, pathText } from "../src/tools/binding-studio/domain.js";
import { compareNames, tokens } from "../src/tools/binding-studio/similarity.js";
import { parseGraphicSlot } from "../src/tools/binding-studio/scenarios.js";
import { readExport } from "../src/tools/binding-studio/reader.js";
import { preview, renderSelection, mappingFromJson, mappingToJson } from "../src/tools/binding-studio/service.js";
import { exportXml, workspace } from "./binding-fixture.mjs";

const TYPES =
  '<Types><ObjectType Name="udt.g" Base="tgml.TGML" DisplayName="AHU graphic"><PropertyTab Name="Bindings"><PropertyGroup Name="B">' +
  ["FanStatus.Value", "AHU1 Runtime.Value", "TT-01.Value", "TT-01.Display.AlarmState", "Unrelated.Value"]
    .map((n) => `<PropertyReference Name="${n}"/>`)
    .join("") +
  '</PropertyGroup></PropertyTab></ObjectType><ObjectType Name="udt.p" Base="menta.Program" DisplayName="Ctrl"><PropertyTab Name="Inputs"><PropertyGroup Name="I">' +
  '<Variable Name="SysFail" VariableReference="Application"><Type Value="system.pt.Boolean"/></Variable>' +
  '<Variable Name="TT-01" VariableReference="Application"><Type Value="system.pt.Double"/></Variable>' +
  "</PropertyGroup></PropertyTab></ObjectType></Types>";
const folder = (name, body) => `<OI NAME="${name}" TYPE="system.base.Folder">${body}</OI>`;
const oi = (name, type) => `<OI NAME="${name}" TYPE="${type}"/>`;
const APP = folder(
  "Application",
  folder(
    "Internal Variables",
    folder("AHU1", oi("FanStatus", "server.point.BV") + oi("SysFail", "server.point.BV") + oi("Runtime", "server.point.AV")) +
      folder("AHU2", oi("SysFail", "server.point.BV") + oi("Runtime", "server.point.AV")) +
      folder("IO", oi("TT-01", "server.point.AV") + oi("TT-01_SP", "server.point.AV")),
  ) +
    folder(
      "Alarms",
      folder("AHU1", oi("TT-01_Alm", "alarm.OutOfReferenceRangeAlarm") + oi("AHU1_SysFail_Alm", "alarm.ChangeOfStateAlarm")),
    ) +
    folder("Trend Log", oi("TT-01", "trend.TLog")) +
    folder("Programs", folder("AHU2", oi("Ctrl", "udt.p"))) +
    folder("Graphics", oi("AHU1", "udt.g")),
);
const S = ["Site"];
const APPLICATION = [...S, "Application"];
const rule = (scenario, dest, options = {}) =>
  makeScope(APPLICATION, [...APPLICATION, dest], scenario, { matching: "similar", ...options });
const byProperty = (decisions) => Object.fromEntries(decisions.map((d) => [`${d.destination.path.at(-1)}#${d.destination.property}`, d]));
const src = (d) =>
  d.binding ? `${pathText(d.binding.source.path).replace("/Site/Application/", "")}#${d.binding.source.property}` : d.status;

test("names: tokens, abbreviations and tiers", () => {
  assert.deepEqual(tokens("FanAStatus"), ["fan", "a", "status"]);
  assert.deepEqual(tokens("SI-AH0101-01A"), ["si", "ah0101", "01a"]);
  assert.deepEqual(tokens("FanSts"), ["fan", "status"]);
  const cmp = (a, b, context = []) => compareNames(a, b, { mode: "similar", context })?.method ?? null;
  assert.equal(cmp("Fan.A.Status", "FanAStatus"), "normalized");
  assert.equal(cmp("AHU1 Runtime", "Runtime", ["AHU1"]), "context");
  assert.equal(cmp("Fan.A.SI-01A", "SI-01A"), "segment");
  assert.equal(cmp("SysMaint", "Maint"), "similar");
  assert.equal(cmp("FanSts", "FanFlt"), null, "partial overlap is a different signal");
  assert.equal(cmp("Pressure", "SAPressSP"), null, "a setpoint is not the measured value");
  assert.equal(cmp("Cmd", "SysStartStopCmd"), null, "one short word inside a long name is too weak");
  assert.equal(cmp("FanAStatus", "FanBStatus"), null, "different equipment letters");
});

test("graphic slots: alarm slots, value slots", () => {
  assert.deepEqual(parseGraphicSlot("TT-01.Display.1.AlarmState"), { key: "TT-01", alarm: true, property: "AlarmState" });
  assert.deepEqual(parseGraphicSlot("TT-01.Value"), { key: "TT-01", alarm: false, property: "Value" });
  assert.deepEqual(parseGraphicSlot("Fan.A.Status"), { key: "Fan.A.Status", alarm: false, property: "Value" });
});

test("a single graphic export is placed in its real folder and replaces the copy in the Application export", async () => {
  const graphic = exportXml(oi("AHU1", "udt.g"), TYPES);
  const ws = await workspace([exportXml(APP, TYPES), graphic], ["app.xml", "graphic.xml"]);
  assert.equal(pathText(ws.files[1].doc.location), "/Site/Application/Graphics");
  assert.match(ws.files[1].located, /inferred/);
  assert.deepEqual(ws.project.shadowed, [{ document: "doc1", by: "doc2", objects: 1 }]);
  const { decisions } = preview(ws, [rule("point_to_graphic", "Graphics")]);
  const fan = decisions.find((d) => d.destination.property === "FanStatus.Value");
  const { outputs } = renderSelection(ws, [rule("point_to_graphic", "Graphics")], [endpointKey(fan.destination)]);
  assert.equal(outputs.length, 1);
  assert.equal(outputs[0].file.name, "graphic.xml", "references are written into the dedicated graphic export");
  const bound = readExport(outputs[0].patched.bytes, outputs[0].file.doc).bindings;
  assert.deepEqual(
    bound.map((b) => [b.destination.property, b.reference]),
    [["FanStatus.Value", "../../Internal Variables/AHU1/FanStatus"]],
  );
});

test("an export whose references escape the root is loaded, not rejected", () => {
  const doc = readExport(
    exportXml('<OI NAME="G" TYPE="udt.g"><PI Name="X.Value"><Reference Object="../../../A/B" Property="Value"/></PI></OI>'),
    { id: "g", name: "g", digest: "g" },
  );
  assert.equal(doc.bindings.length, 0);
  assert.equal(doc.unresolved.length, 1);
});

test("graphic workflow: exact, normalized, equipment words, alarm slot; unrelated names stay unmatched", async () => {
  const ws = await workspace([exportXml(APP, TYPES)]);
  const d = byProperty(preview(ws, [rule("point_to_graphic", "Graphics")]).decisions);
  assert.equal(src(d["AHU1#FanStatus.Value"]), "Internal Variables/AHU1/FanStatus#Value");
  assert.equal(src(d["AHU1#AHU1 Runtime.Value"]), "Internal Variables/AHU1/Runtime#Value", "the AHU1 folder wins over AHU2");
  assert.equal(src(d["AHU1#TT-01.Value"]), "Internal Variables/IO/TT-01#Value", "a tag never matches TT-01_SP loosely");
  assert.equal(src(d["AHU1#TT-01.Display.AlarmState"]), "Alarms/AHU1/TT-01_Alm#AlarmState");
  assert.equal(d["AHU1#Unrelated.Value"].status, "unmatched");
});

test("program inputs: a generic name binds only within the program's own equipment", async () => {
  const ws = await workspace([exportXml(APP, TYPES)]);
  const d = byProperty(preview(ws, [rule("point_to_program", "Programs")]).decisions);
  assert.equal(src(d["Ctrl#SysFail"]), "Internal Variables/AHU2/SysFail#Value");
  assert.equal(src(d["Ctrl#TT-01"]), "Internal Variables/IO/TT-01#Value");
});

test("alarms and trend logs", async () => {
  const ws = await workspace([exportXml(APP, TYPES)]);
  const alarms = byProperty(preview(ws, [rule("point_to_alarm", "Alarms")]).decisions);
  assert.equal(src(alarms["TT-01_Alm#MonitoredVariable"]), "Internal Variables/IO/TT-01#Value");
  assert.equal(src(alarms["AHU1_SysFail_Alm#MonitoredVariable"]), "Internal Variables/AHU1/SysFail#Value");
  const trends = byProperty(preview(ws, [rule("point_to_trend", "Trend Log")]).decisions);
  assert.equal(src(trends["TT-01#LogPoint"]), "Internal Variables/IO/TT-01#Value");
});

test("an explicit choice by full path decides an ambiguous row and survives the mapping file", async () => {
  const app = APP.replace(oi("Runtime", "server.point.AV"), "").replace(folder("IO", ""), "");
  const ws = await workspace([exportXml(app, TYPES)]);
  const base = rule("point_to_graphic", "Graphics", { matching: "exact" });
  const before = byProperty(preview(ws, [base]).decisions);
  assert.equal(before["AHU1#Unrelated.Value"].status, "unmatched");
  const chosen = { ...base, name_map: [["Unrelated.Value", "/Site/Application/Internal Variables/AHU2/SysFail"]] };
  const after = byProperty(preview(ws, mappingFromJson(mappingToJson([chosen]))).decisions);
  assert.equal(after["AHU1#Unrelated.Value"].status, "proposed");
  assert.match(after["AHU1#Unrelated.Value"].reason, /Explicit choice/);
});
