// Library wiring for running the engine under Node (CLI and tests).
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";

const require = createRequire(import.meta.url);

export async function nodeEnv() {
  const initSqlJs = require("sql.js");
  const JSZip = require("jszip");
  const ExcelJS = require("exceljs");
  const SQL = await initSqlJs();
  return { SQL, JSZip, ExcelJS, gunzip: async (b) => new Uint8Array(gunzipSync(b)) };
}
