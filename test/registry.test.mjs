// Platform contract: every registered tool loads and exposes mount(), ids are unique and
// match their folders, and each tool has a context file. Adding a tool must keep this green.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { TOOLS, DEFAULT_TOOL, findTool } from "../src/shell/registry.js";

test("registry entries are complete and unique", () => {
  assert.ok(TOOLS.length >= 2);
  assert.equal(new Set(TOOLS.map((t) => t.id)).size, TOOLS.length);
  for (const t of TOOLS) {
    assert.match(t.id, /^[a-z0-9-]+$/, t.id);
    assert.ok(t.name && t.summary && t.icon && typeof t.load === "function", t.id);
    assert.ok(existsSync(new URL(`../src/tools/${t.id}/index.js`, import.meta.url)), `src/tools/${t.id}/index.js`);
    assert.ok(existsSync(new URL(`../assets/css/tools/${t.id}.css`, import.meta.url)), `assets/css/tools/${t.id}.css`);
    assert.ok(existsSync(new URL(`../context/tools/${t.id}.md`, import.meta.url)), `context/tools/${t.id}.md`);
  }
  assert.equal(findTool(DEFAULT_TOOL).id, DEFAULT_TOOL);
});

test("every tool module loads and exports mount(container, shell)", async () => {
  for (const t of TOOLS) {
    const mod = await t.load();
    assert.equal(typeof mod.mount, "function", t.id);
  }
});
