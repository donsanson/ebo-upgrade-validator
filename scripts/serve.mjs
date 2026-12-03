#!/usr/bin/env node
// Minimal static server for running the validator offline:
//   node scripts/serve.mjs [port]      then open http://localhost:8080
// Binds to localhost only. (ES modules and WebAssembly need http://, not file://.)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const port = Number(process.argv[2]) || 8080;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".md": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xbk": "application/octet-stream",
};
const blocked = ["node_modules", ".git"];

createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = normalize(join(root, p));
    if (!file.startsWith(root + sep) || blocked.some((b) => file.includes(sep + b + sep))) throw Object.assign(new Error(), { code: 403 });
    if (!(await stat(file)).isFile()) throw new Error();
    res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(await readFile(file));
  } catch (e) {
    res.writeHead(e.code === 403 ? 403 : 404).end(e.code === 403 ? "Forbidden" : "Not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`BMS Tools: http://localhost:${port}`));
