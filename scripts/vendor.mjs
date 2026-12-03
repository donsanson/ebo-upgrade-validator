// Copies the browser builds of the third-party libraries into vendor/ so the
// hosted site never loads code from a CDN. Run after `npm install`.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = [
  ["node_modules/sql.js/dist/sql-wasm.js", "vendor/sql-wasm.js"],
  ["node_modules/sql.js/dist/sql-wasm.wasm", "vendor/sql-wasm.wasm"],
  ["node_modules/sql.js/LICENSE", "vendor/LICENSE.sql.js.txt"],
  ["node_modules/jszip/dist/jszip.min.js", "vendor/jszip.min.js"],
  ["node_modules/jszip/LICENSE.markdown", "vendor/LICENSE.jszip.md"],
  ["node_modules/exceljs/dist/exceljs.min.js", "vendor/exceljs.min.js"],
  ["node_modules/exceljs/LICENSE", "vendor/LICENSE.exceljs.txt"],
];
mkdirSync(join(root, "vendor"), { recursive: true });
for (const [from, to] of files) {
  copyFileSync(join(root, from), join(root, to));
  console.log(`${from} -> ${to}`);
}
