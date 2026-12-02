// Browser UI. Everything runs locally: files are read with the File API and
// processed in this tab; nothing is uploaded.

import { openBackup } from "./xbk.js";
import { loadSnapshot } from "./model.js";
import { compareSnapshots } from "./compare.js";
import { buildWorkbook, reportFileName, issueRows } from "./report.js";
import { sevRank } from "./util.js";

const VERSION = "1.0.0";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------------- library loading (vendored, same origin) ----------------
const scripts = new Map();
function loadScript(src) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = () => rej(new Error(`Could not load ${src}`));
      document.head.appendChild(s);
    }));
  }
  return scripts.get(src);
}
let envPromise;
function getEnv() {
  envPromise ??= (async () => {
    await Promise.all([loadScript("vendor/sql-wasm.js"), loadScript("vendor/jszip.min.js")]);
    const SQL = await window.initSqlJs({ locateFile: (f) => `vendor/${f}` });
    const gunzip = async (bytes) => {
      const ds = new DecompressionStream("gzip");
      const out = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
      return new Uint8Array(out);
    };
    return { SQL, JSZip: window.JSZip, gunzip };
  })();
  return envPromise;
}

// ---------------- state ----------------
const state = { old: null, new: null, result: null, tab: "issues", limit: 300 };

function setStatus(msg, isErr = false) {
  const el = $("#status");
  el.textContent = msg;
  el.classList.toggle("err", isErr);
}
function busy(on) {
  document.querySelector(".progress").hidden = !on;
  $("#btn-run").disabled = on || !(state.old && state.new);
  $("#btn-xlsx").disabled = on || !state.result;
}
const fmtMB = (n) => `${(n / 1048576).toFixed(1)} MB`;

// ---------------- file selection ----------------
for (const side of ["old", "new"]) {
  const drop = $(`#drop-${side}`);
  const input = drop.querySelector("input");
  input.addEventListener("change", () => input.files[0] && pick(side, input.files[0]));
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault(); drop.classList.remove("over");
    const f = e.dataTransfer.files[0];
    if (f) pick(side, f);
  });
}

async function pick(side, file) {
  const drop = $(`#drop-${side}`);
  const info = drop.querySelector(".drop-info");
  drop.classList.remove("loaded", "error");
  drop.querySelector(".drop-empty").hidden = true;
  info.hidden = false;
  info.innerHTML = `<div class="file">${esc(file.name)}</div><div class="muted">Opening…</div>`;
  state[side]?.backup.close();
  state[side] = null;
  state.result = null;
  busy(true);
  try {
    const env = await getEnv();
    const backup = await openBackup(await file.arrayBuffer(), file.name, env, (m) => setStatus(m));
    state[side] = { backup, file };
    const i = backup.info;
    info.innerHTML = `<div class="file">${esc(i.fileName)}</div><dl>
      <dt>Product</dt><dd>${esc(i.product)}</dd>
      <dt>Version</dt><dd>${esc(i.revision || "unknown")}</dd>
      <dt>Server</dt><dd>${esc(i.serverPath || i.serverName || "unknown")}</dd>
      <dt>Type</dt><dd>${esc(i.serverType || "unknown")}</dd>
      <dt>Backup time</dt><dd>${esc(i.backupTime || "unknown")}</dd>
      <dt>Database</dt><dd>${fmtMB(i.dbSize)}</dd></dl>`;
    drop.classList.add("loaded");
    setStatus("");
  } catch (e) {
    drop.classList.add("error");
    info.innerHTML = `<div class="file">${esc(file.name)}</div><div class="err">${esc(e.message)}</div>`;
    setStatus("");
  }
  pairWarnings();
  busy(false);
}

function pairWarnings() {
  const w = [];
  const a = state.old?.backup.info, b = state.new?.backup.info;
  if (a && b) {
    if (a.serverName && b.serverName && a.serverName !== b.serverName)
      w.push(`Server names differ (${a.serverName} vs ${b.serverName}). Make sure both backups are of the same server.`);
    const v = (s) => s.split(".").map(Number);
    const [x, y] = [v(a.revision), v(b.revision)];
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if ((x[i] || 0) > (y[i] || 0)) { w.push(`The "before" backup (${a.revision}) is newer than the "after" backup (${b.revision}). Did you swap them?`); break; }
      if ((x[i] || 0) < (y[i] || 0)) break;
    }
    if (a.backupTime && b.backupTime && a.backupTime > b.backupTime)
      w.push("The \"before\" backup was taken later than the \"after\" backup.");
    if (state.old.file.size === state.new.file.size && state.old.file.name === state.new.file.name)
      w.push("The same file was chosen twice.");
  }
  const el = $("#pair-warnings");
  el.hidden = !w.length;
  el.innerHTML = w.length ? `<ul>${w.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
}

// ---------------- validation ----------------
$("#btn-run").addEventListener("click", async () => {
  busy(true);
  $("#results").hidden = true;
  try {
    const t0 = performance.now();
    const so = await loadSnapshot(state.old.backup, setStatus);
    const sn = await loadSnapshot(state.new.backup, setStatus);
    state.result = await compareSnapshots(so, sn, {
      includeSystem: $("#opt-system").checked,
      includeVariables: $("#opt-vars").checked,
    }, setStatus);
    state.result.issues = issueRows(state.result);
    setStatus(`Validated in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    render();
  } catch (e) {
    console.error(e);
    setStatus(`Validation failed: ${e.message}`, true);
  }
  busy(false);
});

$("#btn-xlsx").addEventListener("click", async () => {
  if (!state.result) return;
  busy(true);
  try {
    setStatus("Building Excel report…");
    await loadScript("vendor/exceljs.min.js");
    const bytes = await buildWorkbook(state.result, window.ExcelJS, { includeMatches: $("#opt-matches").checked });
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url; a.download = reportFileName(state.result);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    setStatus(`Saved ${a.download}`);
  } catch (e) {
    console.error(e);
    setStatus(`Excel export failed: ${e.message}`, true);
  }
  busy(false);
});

// ---------------- results ----------------
const sevBadge = (s) => `<span class="sev ${esc(s)}">${esc(s)}</span>`;

const TABS = {
  issues: {
    label: "Issues", rows: (r) => r.issues, defaultFilter: "all",
    cols: [
      { k: "severity", l: "Severity", sev: true }, { k: "section", l: "Area" }, { k: "category", l: "Category" },
      { k: "path", l: "Path", cls: "path" }, { k: "item", l: "Property / item" },
      { k: "before", l: "Value", side: "old", pair: "after", cls: "pre" }, { k: "after", l: "Value", side: "new", pair: "before", cls: "pre" },
      { k: "status", l: "Status" }, { k: "notes", l: "Notes", cls: "pre" },
    ],
  },
  io: {
    label: "IO Points", rows: (r) => r.ioPoints, defaultFilter: "all",
    cols: [
      { k: "severity", l: "Severity", sev: true }, { k: "point", l: "Point", cls: "nowrap" },
      { k: "oldModule", l: "Module", side: "old", pair: "newModule" }, { k: "newModule", l: "Module", side: "new", pair: "oldModule" },
      { k: "oldDescr", l: "Description", side: "old", pair: "newDescr" }, { k: "newDescr", l: "Description", side: "new", pair: "oldDescr" },
      { k: "oldChannel", l: "Channel", side: "old", pair: "newChannel" }, { k: "newChannel", l: "Channel", side: "new", pair: "oldChannel" },
      { k: "oldElec", l: "Elec. range", side: "old", pair: "newElec" }, { k: "newElec", l: "Elec. range", side: "new", pair: "oldElec" },
      { k: "oldEng", l: "Eng. range", side: "old", pair: "newEng" }, { k: "newEng", l: "Eng. range", side: "new", pair: "oldEng" },
      { k: "oldUnit", l: "Unit", side: "old", pair: "newUnit" }, { k: "newUnit", l: "Unit", side: "new", pair: "oldUnit" },
      { k: "status", l: "Status" },
    ],
  },
  objects: {
    label: "Objects", rows: (r) => r.objects,
    cols: [
      { k: "severity", l: "Severity", sev: true }, { k: "category", l: "Category" },
      { k: "path", l: "Path", side: "old", cls: "path", pair: "newPath" }, { k: "newPath", l: "Path", side: "new", cls: "path", pair: "path" },
      { k: "oldType", l: "Type", side: "old", pair: "newType" }, { k: "newType", l: "Type", side: "new", pair: "oldType" },
      { k: "oldDescr", l: "Description", side: "old", pair: "newDescr" }, { k: "newDescr", l: "Description", side: "new", pair: "oldDescr" },
      { k: "status", l: "Status" }, { k: "notes", l: "Notes" },
    ],
  },
  properties: {
    label: "Properties", rows: (r) => r.properties,
    cols: [
      { k: "severity", l: "Severity", sev: true }, { k: "category", l: "Category" }, { k: "path", l: "Object", cls: "path" },
      { k: "property", l: "Property" }, { k: "cls", l: "Kind" },
      { k: "oldValue", l: "Value", side: "old", pair: "newValue", cls: "pre" }, { k: "newValue", l: "Value", side: "new", pair: "oldValue", cls: "pre" },
      { k: "oldUnit", l: "Unit", side: "old", pair: "newUnit" }, { k: "newUnit", l: "Unit", side: "new", pair: "oldUnit" },
      { k: "status", l: "Status" }, { k: "notes", l: "Notes" },
    ],
  },
  bindings: {
    label: "Bindings", rows: (r) => r.bindings,
    cols: [
      { k: "severity", l: "Severity", sev: true }, { k: "category", l: "Category" },
      { k: "subject", l: "Bound object", cls: "path" }, { k: "property", l: "Property" },
      { k: "oldSource", l: "Source", side: "old", pair: "newSource", cls: "path pre" }, { k: "newSource", l: "Source", side: "new", pair: "oldSource", cls: "path pre" },
      { k: "status", l: "Status" }, { k: "notes", l: "Notes" },
    ],
  },
  programs: {
    label: "Programs & Graphics", rows: (r) => r.programs, defaultFilter: "all",
    cols: [
      { k: "severity", l: "Severity", sev: true }, { k: "kind", l: "Kind" }, { k: "path", l: "Path", cls: "path" },
      { k: "status", l: "Status" }, { k: "details", l: "Checks performed", cls: "pre" },
    ],
  },
  references: {
    label: "Unresolved refs", rows: (r) => r.references, defaultFilter: "all",
    cols: [
      { k: "severity", l: "Severity", sev: true }, { k: "category", l: "Category" },
      { k: "path", l: "Referenced path", cls: "path" }, { k: "status", l: "Status" },
    ],
  },
};

function render() {
  const r = state.result;
  $("#results").hidden = false;
  const vText = {
    PASS: "Everything configured before the upgrade was found unchanged after it.",
    REVIEW: "No objects were lost, but some values or bindings differ. Review the issues below before signing off.",
    FAIL: "Objects, programs or bindings from before the upgrade are missing after it.",
  }[r.verdict];
  $("#verdict").className = `verdict ${r.verdict}`;
  $("#verdict").innerHTML = `<span class="big">${r.verdict}</span><p>${esc(vText)}<br><small>${esc(r.old.serverName)} ${esc(r.old.revision)} → ${esc(r.new.serverName)} ${esc(r.new.revision)}</small></p>`;

  const t = r.totals;
  const appMissing = r.objects.filter((o) => o.status === "Missing in new" && o.category !== "System").length;
  const kpi = (v, l, cls = "") => `<div class="kpi ${cls}"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div></div>`;
  $("#kpis").innerHTML = [
    kpi(`${t.oldObjects} → ${t.newObjects}`, "Objects before → after"),
    kpi(appMissing, "Application/IO objects missing", appMissing ? "bad" : "good"),
    kpi(t.missing - appMissing, "System objects missing", ""),
    kpi(t.propMismatches, "Property differences", t.propMismatches ? "" : "good"),
    kpi(t.bindingsMissing, "Bindings lost", t.bindingsMissing ? "bad" : "good"),
    kpi(`${t.programs - t.programsDiffer}/${t.programs}`, "Programs & graphics identical", t.programsDiffer ? "bad" : "good"),
    kpi(r.sevCounts.Critical + r.sevCounts.High, "Critical + High findings", r.sevCounts.Critical ? "bad" : ""),
  ].join("");

  const ct = $("#cat-table");
  ct.innerHTML = `<thead><tr><th>Category</th><th>Before</th><th>After</th><th>Matched</th><th>Missing</th><th>Added</th><th>Props compared</th><th>Prop issues</th><th>Worst</th></tr></thead><tbody>${
    r.categories.map((c) => `<tr><td>${esc(c.category)}</td><td class="num">${c.oldCount}</td><td class="num">${c.newCount}</td><td class="num">${c.matched}</td><td class="num${c.missing ? " diff" : ""}">${c.missing}</td><td class="num">${c.added}</td><td class="num">${c.propsCompared}</td><td class="num">${c.propMismatches}</td><td>${sevBadge(c.worst)}</td></tr>`).join("")
  }</tbody>`;

  const cats = [...new Set(r.categories.map((c) => c.category))];
  $("#f-cat").innerHTML = `<option value="">All categories</option>` + cats.map((c) => `<option>${esc(c)}</option>`).join("");

  $("#tabs").innerHTML = Object.entries(TABS).map(([k, tb]) => {
    const rows = tb.rows(r);
    const n = rows.filter((x) => sevRank(x.severity) <= sevRank("Low")).length;
    return `<button role="tab" data-tab="${k}" aria-selected="${k === state.tab}">${esc(tb.label)}<span class="count${n ? " hot" : ""}">${n ? n : rows.length}</span></button>`;
  }).join("");
  selectTab(state.tab);
}

$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tab]");
  if (b) selectTab(b.dataset.tab);
});
function selectTab(k) {
  state.tab = k;
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === k)));
  $("#f-sev").value = k === "issues" ? "all" : (TABS[k].defaultFilter || "issues");
  state.limit = 300;
  renderTable();
}
for (const id of ["#f-search", "#f-sev", "#f-cat"]) $(id).addEventListener("input", () => { state.limit = 300; renderTable(); });
$("#btn-more").addEventListener("click", () => { state.limit += 500; renderTable(); });

function filteredRows() {
  const tb = TABS[state.tab];
  const q = $("#f-search").value.trim().toLowerCase();
  const sev = $("#f-sev").value, cat = $("#f-cat").value;
  return tb.rows(state.result).filter((row) => {
    if (sev === "issues" && sevRank(row.severity) > sevRank("Low")) return false;
    if (sev !== "issues" && sev !== "all" && row.severity !== sev) return false;
    if (cat && row.category && row.category !== cat) return false;
    if (q && !tb.cols.some((c) => String(row[c.k] ?? "").toLowerCase().includes(q))) return false;
    return true;
  });
}

function renderTable() {
  const tb = TABS[state.tab];
  const rows = filteredRows();
  state.view = rows;
  const shown = rows.slice(0, state.limit);
  const sideLabel = { old: "before", new: "after" };
  const head = `<thead><tr>${tb.cols.map((c) => `<th class="${c.side || ""}">${esc(c.l)}${c.side ? ` <small>(${sideLabel[c.side]})</small>` : ""}</th>`).join("")}</tr></thead>`;
  const body = shown.map((row, i) => {
    const flag = sevRank(row.severity) <= sevRank("Low");
    return `<tr data-i="${i}">${tb.cols.map((c) => {
      if (c.sev) return `<td>${sevBadge(row[c.k])}</td>`;
      const v = row[c.k] ?? "";
      const diff = flag && c.pair && String(v) !== String(row[c.pair] ?? "");
      const cls = [c.side || "", c.cls || "", diff ? "diff" : ""].join(" ").trim();
      return `<td class="${cls}">${esc(v)}</td>`;
    }).join("")}</tr>`;
  }).join("");
  $("#data-table").innerHTML = head + `<tbody>${body || `<tr><td colspan="${tb.cols.length}" class="muted">No rows match the filter.</td></tr>`}</tbody>`;
  $("#f-count").textContent = `${shown.length.toLocaleString("en-US")} of ${rows.length.toLocaleString("en-US")} rows`;
  $("#btn-more").hidden = rows.length <= state.limit;
}

// ---------------- detail dialog ----------------
$("#data-table").addEventListener("click", (e) => {
  const tr = e.target.closest("tbody tr[data-i]");
  if (!tr) return;
  const row = state.view[Number(tr.dataset.i)];
  const tb = TABS[state.tab];
  $("#detail-title").textContent = row.path || row.newPath || row.subject || row.point || "";
  let html = `<div class="kv"><div class="h">Field</div><div class="h">Before upgrade</div><div class="h">After upgrade</div>`;
  const done = new Set();
  for (const c of tb.cols) {
    if (done.has(c.k)) continue;
    done.add(c.k);
    if (c.side) {
      const other = tb.cols.find((x) => x.k === c.pair);
      if (other) done.add(other.k);
      const [o, n] = c.side === "old" ? [row[c.k], row[c.pair]] : [row[c.pair], row[c.k]];
      html += `<div class="h">${esc(c.l)}</div><div class="o">${esc(o)}</div><div class="n">${esc(n)}</div>`;
    } else {
      html += `<div class="h">${esc(c.l)}</div><div class="span2">${c.sev ? sevBadge(row[c.k]) : esc(row[c.k])}</div>`;
    }
  }
  html += "</div>";
  const path = row.path || row.newPath;
  for (const d of state.result.codeDiffs.filter((x) => x.path === path)) {
    html += `<h4>${esc(d.kind)} - ${esc(d.file)}: ${d.diff.changed} line(s) differ</h4>${codeDiffTable(d.diff)}`;
  }
  $("#detail-body").innerHTML = html;
  $("#detail").showModal();
});

function codeDiffTable(diff) {
  const cls = { "=": "", "-": "op-del", "+": "op-add", "~": "op-chg" };
  const show = new Set();
  diff.rows.forEach((r, i) => { if (r.op !== "=") for (let k = i - 3; k <= i + 3; k++) show.add(k); });
  let last = -2, out = "";
  diff.rows.forEach((r, i) => {
    if (!show.has(i)) return;
    if (i !== last + 1) out += `<tr class="gap"><td colspan="4">⋯</td></tr>`;
    last = i;
    out += `<tr class="${cls[r.op]}"><td class="ln">${r.ai ?? ""}</td><td class="a">${esc(r.a ?? "")}</td><td class="ln">${r.bi ?? ""}</td><td class="b">${esc(r.b ?? "")}</td></tr>`;
  });
  return `<table class="code-diff"><tbody>${out}</tbody></table>`;
}

$("#app-version").textContent = `v${VERSION}`;
