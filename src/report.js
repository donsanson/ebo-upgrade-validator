// Excel report (ExcelJS - same code in browser and Node).

const SEV_FILL = {
  Critical: "FFC62828", High: "FFF4B6B6", Medium: "FFFFE0A3", Low: "FFFFF5CC", Info: "FFDCEBFA", OK: "FFE3F2E1",
};
const SEV_FONT = { Critical: "FFFFFFFF" };
const HEAD_FILL = "FF1F3A5F";
const OLD_FILL = "FFF3F0FA";
const NEW_FILL = "FFEAF4F4";
const VERDICT_FILL = { PASS: "FF2E7D32", REVIEW: "FFE08E0B", FAIL: "FFC62828" };

const clip = (v) => {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return s.length > 32000 ? s.slice(0, 32000) + " ...(truncated)" : s;
};

function addTable(wb, name, columns, rows, { sevKey = "severity", oldKeys = [], newKeys = [], tab } = {}) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }], properties: { tabColor: tab ? { argb: tab } : undefined } });
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width || 18 }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 30;
  columns.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    let fill = HEAD_FILL;
    if (oldKeys.includes(c.key)) fill = "FF5B4A8B";
    if (newKeys.includes(c.key)) fill = "FF2B6F6F";
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
  });
  const sevCol = columns.findIndex((c) => c.key === sevKey) + 1;
  for (const r of rows) {
    const row = ws.addRow(Object.fromEntries(columns.map((c) => [c.key, clip(r[c.key])])));
    row.alignment = { vertical: "top", wrapText: true };
    columns.forEach((c, i) => {
      if (oldKeys.includes(c.key)) row.getCell(i + 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: OLD_FILL } };
      if (newKeys.includes(c.key)) row.getCell(i + 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: NEW_FILL } };
    });
    if (sevCol > 0) {
      const sev = r[sevKey];
      const cell = row.getCell(sevCol);
      if (SEV_FILL[sev]) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SEV_FILL[sev] } };
      cell.font = { bold: sev !== "OK", color: SEV_FONT[sev] ? { argb: SEV_FONT[sev] } : undefined };
      // Highlight the differing old/new values on problem rows.
      if (sev && !["OK", "Info"].includes(sev)) {
        columns.forEach((c, i) => {
          if (oldKeys.includes(c.key) || newKeys.includes(c.key)) {
            const pair = oldKeys.includes(c.key) ? newKeys[oldKeys.indexOf(c.key)] : oldKeys[newKeys.indexOf(c.key)];
            if (pair && String(r[c.key] ?? "") !== String(r[pair] ?? "")) row.getCell(i + 1).font = { bold: true, color: { argb: "FFB71C1C" } };
          }
        });
      }
    }
  }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, rows.length + 1), column: columns.length } };
  return ws;
}

/**
 * @param result output of compareSnapshots()
 * @param ExcelJS the ExcelJS module
 * @param opts { includeMatches: true }
 * @returns {Promise<Uint8Array>} xlsx bytes
 */
export async function buildWorkbook(result, ExcelJS, opts = {}) {
  const includeMatches = opts.includeMatches !== false;
  const keep = (rows) => (includeMatches ? rows : rows.filter((r) => r.severity !== "OK"));
  const wb = new ExcelJS.Workbook();
  wb.creator = "EBO Upgrade Validator";
  wb.created = new Date();

  // ---------------- Summary ----------------
  const ws = wb.addWorksheet("Summary", { properties: { tabColor: { argb: HEAD_FILL } }, views: [{ showGridLines: false }] });
  ws.columns = [{ width: 30 }, { width: 46 }, { width: 46 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }];
  ws.mergeCells("A1:I1");
  ws.getCell("A1").value = "Upgrade Validation Report";
  ws.getCell("A1").font = { size: 18, bold: true, color: { argb: HEAD_FILL } };
  ws.mergeCells("A2:I2");
  ws.getCell("A2").value = `Generated ${result.generated.replace("T", " ").slice(0, 19)} UTC by EBO Upgrade Validator`;
  ws.getCell("A2").font = { italic: true, color: { argb: "FF666666" } };

  const v = ws.getCell("A4");
  ws.mergeCells("A4:C4");
  const verdictText = {
    PASS: "PASS - everything configured before the upgrade was found unchanged after it",
    REVIEW: "REVIEW - no objects lost, but some values/bindings differ and need an engineer's review",
    FAIL: "FAIL - objects, programs or bindings from before the upgrade are missing after it",
  }[result.verdict];
  v.value = verdictText;
  v.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  v.fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERDICT_FILL[result.verdict] } };
  v.alignment = { vertical: "middle", wrapText: true };
  ws.getRow(4).height = 36;

  const meta = [
    ["", "BEFORE upgrade", "AFTER upgrade"],
    ["Backup file", result.old.fileName, result.new.fileName],
    ["Product", result.old.product, result.new.product],
    ["Version", result.old.revision, result.new.revision],
    ["Server", result.old.serverPath || result.old.serverName, result.new.serverPath || result.new.serverName],
    ["Server type", result.old.serverType, result.new.serverType],
    ["Backup time", result.old.backupTime, result.new.backupTime],
    ["Objects compared", result.totals.oldObjects, result.totals.newObjects],
    ["Bindings", result.totals.bindingsOld, result.totals.bindingsNew],
  ];
  let r0 = 6;
  meta.forEach((m, i) => {
    const row = ws.getRow(r0 + i);
    row.values = m;
    row.getCell(1).font = { bold: true };
    if (i === 0) {
      row.getCell(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF5B4A8B" } };
      row.getCell(3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2B6F6F" } };
      row.getCell(2).font = row.getCell(3).font = { bold: true, color: { argb: "FFFFFFFF" } };
    } else {
      row.getCell(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: OLD_FILL } };
      row.getCell(3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: NEW_FILL } };
    }
  });
  r0 += meta.length + 1;

  ws.getRow(r0).values = ["Findings by severity"];
  ws.getRow(r0).font = { bold: true, size: 12 };
  r0++;
  const sevExplain = {
    Critical: "Lost in the upgrade (object, program or binding missing)",
    High: "Configuration value, program code or binding differs",
    Medium: "Stored setpoint/value, description or type differs",
    Low: "Minor / pre-existing / runtime state",
    Info: "Expected change or new in the new version",
    OK: "Identical",
  };
  for (const s of ["Critical", "High", "Medium", "Low", "Info", "OK"]) {
    const row = ws.getRow(r0++);
    row.values = [s, result.sevCounts[s], sevExplain[s]];
    row.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: SEV_FILL[s] } };
    row.getCell(1).font = { bold: true, color: SEV_FONT[s] ? { argb: SEV_FONT[s] } : undefined };
    row.getCell(2).alignment = { horizontal: "left" };
  }
  r0++;
  ws.getRow(r0).values = ["Results by category"];
  ws.getRow(r0).font = { bold: true, size: 12 };
  r0++;
  const hdr = ws.getRow(r0++);
  hdr.values = ["Category", "Objects before", "Objects after", "Matched", "Missing", "Added", "Props compared", "Prop issues", "Worst"];
  hdr.font = { bold: true, color: { argb: "FFFFFFFF" } };
  for (let i = 1; i <= 9; i++) hdr.getCell(i).fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_FILL } };
  for (const c of result.categories) {
    const row = ws.getRow(r0++);
    row.values = [c.category, c.oldCount, c.newCount, c.matched, c.missing, c.added, c.propsCompared, c.propMismatches, c.worst];
    row.getCell(9).fill = { type: "pattern", pattern: "solid", fgColor: { argb: SEV_FILL[c.worst] } };
    if (c.missing) row.getCell(5).font = { bold: true, color: { argb: "FFC62828" } };
    for (let i = 2; i <= 8; i++) row.getCell(i).alignment = { horizontal: "center" };
  }
  r0++;
  const notes = [
    "How to read this report:",
    "- 'Issues' lists every finding that needs attention, worst first. Other sheets hold the full side-by-side comparison.",
    "- Purple columns = BEFORE the upgrade, teal columns = AFTER. Differing values are shown in bold red.",
    "- Variables (Value of AV/BV, program variables) hold live values; differences there are often runtime, not configuration.",
    "- Objects on other servers cannot be checked from a single-server backup and are marked as external.",
    `- System folder ${result.options.includeSystem ? "included (severities lowered one level - many system objects change by design)" : "excluded"}.`,
  ];
  for (const n of notes) {
    ws.mergeCells(`A${r0}:I${r0}`);
    ws.getCell(`A${r0}`).value = n;
    ws.getCell(`A${r0}`).font = n.endsWith(":") ? { bold: true } : { color: { argb: "FF444444" } };
    r0++;
  }

  // ---------------- Issues ----------------
  const issues = issueRows(result);
  addTable(wb, "Issues", [
    { header: "Severity", key: "severity", width: 11 }, { header: "Area", key: "section", width: 11 },
    { header: "Category", key: "category", width: 20 }, { header: "Path", key: "path", width: 55 },
    { header: "Property / Item", key: "item", width: 26 }, { header: "Before upgrade", key: "before", width: 36 },
    { header: "After upgrade", key: "after", width: 36 }, { header: "Status", key: "status", width: 20 },
    { header: "Notes", key: "notes", width: 60 },
  ], issues, { oldKeys: ["before"], newKeys: ["after"], tab: "FFC62828" });

  // ---------------- IO Points ----------------
  addTable(wb, "IO Points", [
    { header: "Point", key: "point", width: 22 },
    { header: "Module (before)", key: "oldModule", width: 22 }, { header: "Module (after)", key: "newModule", width: 22 },
    { header: "Type (before)", key: "oldType", width: 16 }, { header: "Type (after)", key: "newType", width: 16 },
    { header: "Description (before)", key: "oldDescr", width: 30 }, { header: "Description (after)", key: "newDescr", width: 30 },
    { header: "Channel (before)", key: "oldChannel", width: 14 }, { header: "Channel (after)", key: "newChannel", width: 14 },
    { header: "Electrical range (before)", key: "oldElec", width: 16 }, { header: "Electrical range (after)", key: "newElec", width: 16 },
    { header: "Engineering range (before)", key: "oldEng", width: 16 }, { header: "Engineering range (after)", key: "newEng", width: 16 },
    { header: "Unit (before)", key: "oldUnit", width: 10 }, { header: "Unit (after)", key: "newUnit", width: 10 },
    { header: "Status", key: "status", width: 16 }, { header: "Severity", key: "severity", width: 11 },
    { header: "Path (after)", key: "newPath", width: 50 },
  ], keep(result.ioPoints), {
    oldKeys: ["oldModule", "oldType", "oldDescr", "oldChannel", "oldElec", "oldEng", "oldUnit"],
    newKeys: ["newModule", "newType", "newDescr", "newChannel", "newElec", "newEng", "newUnit"],
    tab: "FF2B6F6F",
  });

  // ---------------- Objects ----------------
  addTable(wb, "Objects", [
    { header: "Category", key: "category", width: 20 }, { header: "Path (before)", key: "path", width: 55 },
    { header: "Path (after)", key: "newPath", width: 55 }, { header: "Type (before)", key: "oldType", width: 32 },
    { header: "Type (after)", key: "newType", width: 32 }, { header: "Description (before)", key: "oldDescr", width: 30 },
    { header: "Description (after)", key: "newDescr", width: 30 }, { header: "Status", key: "status", width: 18 },
    { header: "Severity", key: "severity", width: 11 }, { header: "Notes", key: "notes", width: 50 },
  ], keep(result.objects), { oldKeys: ["path", "oldType", "oldDescr"], newKeys: ["newPath", "newType", "newDescr"] });

  // ---------------- Properties ----------------
  addTable(wb, "Properties", [
    { header: "Category", key: "category", width: 20 }, { header: "Object path", key: "path", width: 55 },
    { header: "Property", key: "property", width: 24 }, { header: "Display name", key: "label", width: 24 },
    { header: "Kind", key: "cls", width: 14 },
    { header: "Value (before)", key: "oldValue", width: 30 }, { header: "Value (after)", key: "newValue", width: 30 },
    { header: "Unit (before)", key: "oldUnit", width: 10 }, { header: "Unit (after)", key: "newUnit", width: 10 },
    { header: "Source (before)", key: "oldSource", width: 12 }, { header: "Source (after)", key: "newSource", width: 12 },
    { header: "Status", key: "status", width: 16 }, { header: "Severity", key: "severity", width: 11 },
    { header: "Notes", key: "notes", width: 50 },
  ], keep(result.properties), { oldKeys: ["oldValue", "oldUnit", "oldSource"], newKeys: ["newValue", "newUnit", "newSource"] });

  // ---------------- Bindings ----------------
  addTable(wb, "Bindings", [
    { header: "Category", key: "category", width: 20 }, { header: "Bound object", key: "subject", width: 55 },
    { header: "Bound property", key: "property", width: 26 },
    { header: "Source (before)", key: "oldSource", width: 55 }, { header: "Source (after)", key: "newSource", width: 55 },
    { header: "Status", key: "status", width: 20 }, { header: "Severity", key: "severity", width: 11 },
    { header: "Notes", key: "notes", width: 50 },
  ], keep(result.bindings), { oldKeys: ["oldSource"], newKeys: ["newSource"] });

  // ---------------- Programs ----------------
  addTable(wb, "Programs & Graphics", [
    { header: "Kind", key: "kind", width: 16 }, { header: "Path", key: "path", width: 50 },
    { header: "Status", key: "status", width: 18 }, { header: "Severity", key: "severity", width: 11 },
    { header: "Checks performed", key: "details", width: 70 },
    { header: "Type (before)", key: "oldType", width: 40 }, { header: "Type (after)", key: "newType", width: 40 },
  ], result.programs, { tab: "FF5B4A8B" });

  // ---------------- Code diffs ----------------
  if (result.codeDiffs.length) {
    const cd = wb.addWorksheet("Code Differences", { views: [{ state: "frozen", ySplit: 1 }] });
    cd.columns = [{ header: "Program", width: 40 }, { header: "Line (before)", width: 8 }, { header: "Before upgrade", width: 70 },
      { header: "Line (after)", width: 8 }, { header: "After upgrade", width: 70 }, { header: "Change", width: 10 }];
    cd.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    for (let i = 1; i <= 6; i++) cd.getRow(1).getCell(i).fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_FILL } };
    const opName = { "=": "", "-": "Removed", "+": "Added", "~": "Changed" };
    const opFill = { "-": "FFF4B6B6", "+": "FFCDEBC9", "~": "FFFFE0A3" };
    for (const d of result.codeDiffs) {
      const h = cd.addRow([`${d.path} - ${d.file}`]);
      h.font = { bold: true };
      // Only changed lines with 2 lines of context.
      const rows = d.diff.rows;
      const show = new Set();
      rows.forEach((r, i) => { if (r.op !== "=") for (let k = i - 2; k <= i + 2; k++) show.add(k); });
      let last = -2;
      rows.forEach((r, i) => {
        if (!show.has(i)) return;
        if (i !== last + 1) cd.addRow(["", "", "...", "", "..."]);
        last = i;
        const row = cd.addRow(["", r.ai ?? "", clip(r.a ?? ""), r.bi ?? "", clip(r.b ?? ""), opName[r.op]]);
        if (opFill[r.op]) [3, 5, 6].forEach((c) => (row.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: opFill[r.op] } }));
        row.getCell(3).font = row.getCell(5).font = { name: "Consolas" };
      });
      cd.addRow([]);
    }
  }

  // ---------------- References ----------------
  addTable(wb, "Unresolved References", [
    { header: "Category", key: "category", width: 20 }, { header: "Referenced path", key: "path", width: 70 },
    { header: "Status", key: "status", width: 28 }, { header: "Severity", key: "severity", width: 11 },
    { header: "Notes", key: "notes", width: 60 },
  ], result.references);

  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf);
}

/** Every finding that needs attention (Critical..Low), worst first, app folders before System. */
export function issueRows(result) {
  const issues = [];
  const add = (section, rows, map) => {
    for (const r of rows) if (!["OK", "Info"].includes(r.severity)) issues.push({ section, ...map(r), severity: r.severity });
  };
  add("Object", result.objects, (r) => ({ category: r.category, path: r.path || r.newPath, item: r.name, before: r.oldType + (r.oldDescr ? ` | ${r.oldDescr}` : ""), after: r.newType + (r.newDescr ? ` | ${r.newDescr}` : ""), status: r.status, notes: r.notes }));
  add("Property", result.properties, (r) => ({ category: r.category, path: r.path, item: r.property, before: `${r.oldValue} ${r.oldUnit}`.trim(), after: `${r.newValue} ${r.newUnit}`.trim(), status: r.status, notes: r.notes }));
  add("Binding", result.bindings, (r) => ({ category: r.category, path: r.subject, item: r.property, before: r.oldSource, after: r.newSource, status: r.status, notes: r.notes }));
  add("Program", result.programs, (r) => ({ category: r.category, path: r.path, item: r.kind, before: r.oldType, after: r.newType, status: r.status, notes: r.details }));
  add("Reference", result.references, (r) => ({ category: r.category, path: r.path, item: "", before: "", after: "", status: r.status, notes: r.notes }));
  const rank = { Critical: 0, High: 1, Medium: 2, Low: 3 };
  issues.sort((a, b) => rank[a.severity] - rank[b.severity] || (a.category === "System") - (b.category === "System") || a.path.localeCompare(b.path));
  return issues;
}

export function reportFileName(result) {
  const s = (result.new.serverName || result.old.serverName || "server").replace(/[^\w.-]+/g, "_");
  const d = result.generated.slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  return `UpgradeValidation_${s}_${d}.xlsx`;
}
