#!/usr/bin/env node
// Command line: node scripts/cli.mjs <before.xbk> <after.xbk> [report.xlsx] [--no-system] [--no-variables] [--issues-only]
import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { nodeEnv } from "./node-env.mjs";
import { openBackup } from "../src/core/xbk.js";
import { loadSnapshot } from "../src/core/model.js";
import { compareSnapshots } from "../src/tools/upgrade-validator/compare.js";
import { buildWorkbook, reportFileName } from "../src/tools/upgrade-validator/report.js";

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const files = args.filter((a) => !a.startsWith("--"));
if (files.length < 2 || flags.has("--help")) {
  console.log("Usage: node scripts/cli.mjs <before.xbk> <after.xbk> [report.xlsx] [--no-system] [--no-variables] [--issues-only]");
  process.exit(files.length < 2 ? 2 : 0);
}

const env = await nodeEnv();
const snaps = [],
  backups = [];
for (const f of files.slice(0, 2)) {
  const b = await openBackup(readFileSync(f), basename(f), env, (m) => console.log(m));
  backups.push(b);
  snaps.push(await loadSnapshot(b, (m) => console.log(m)));
}
// Snapshots read type definitions lazily, so keep the databases open until here.
const result = await compareSnapshots(
  snaps[0],
  snaps[1],
  {
    includeSystem: !flags.has("--no-system"),
    includeVariables: !flags.has("--no-variables"),
  },
  (m) => console.log(m),
);
backups.forEach((b) => b.close());
const out = resolve(files[2] || reportFileName(result));
writeFileSync(out, await buildWorkbook(result, env.ExcelJS, { includeMatches: !flags.has("--issues-only") }));

console.log(`\nVerdict: ${result.verdict}`);
console.log(
  Object.entries(result.sevCounts)
    .map(([k, v]) => `${k}: ${v}`)
    .join("  "),
);
console.log(`Report written to ${out}`);
process.exit(result.verdict === "FAIL" ? 1 : 0);
