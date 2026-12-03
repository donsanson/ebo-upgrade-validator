// Browser wiring for the vendored libraries (same origin only, no CDN).
// Node gets the same shape from scripts/node-env.mjs.

const loaded = new Map();
const base = new URL("../../", import.meta.url); // repository root

export function loadScript(path) {
  if (!loaded.has(path)) {
    loaded.set(
      path,
      new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = new URL(path, base).href;
        s.onload = resolve;
        s.onerror = () => reject(new Error(`Could not load ${path}`));
        document.head.appendChild(s);
      }),
    );
  }
  return loaded.get(path);
}

let envPromise;
/** { SQL, JSZip, gunzip } for reading .xbk backups. */
export function getBackupEnv() {
  envPromise ??= (async () => {
    await Promise.all([loadScript("vendor/sql-wasm.js"), loadScript("vendor/jszip.min.js")]);
    const SQL = await window.initSqlJs({ locateFile: (f) => new URL(`vendor/${f}`, base).href });
    const gunzip = async (bytes) => {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    };
    return { SQL, JSZip: window.JSZip, gunzip };
  })();
  return envPromise;
}

/** ExcelJS, loaded on first use (it is the largest library). */
export async function getExcelJS() {
  await loadScript("vendor/exceljs.min.js");
  return window.ExcelJS;
}

/** JSZip (already loaded for backups; loaded here when a tool only writes ZIPs). */
export async function getJSZip() {
  await loadScript("vendor/jszip.min.js");
  return window.JSZip;
}
