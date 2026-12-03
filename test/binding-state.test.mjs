// The Binding Studio invalidation contract (what the screen enables and discards).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createState,
  setWorkspace,
  setScopes,
  setPreview,
  select,
  setValidation,
  canExport,
  stepsOpen,
} from "../src/tools/binding-studio/state.js";

const ws = { documents: [{}], project: {} };

test("new files reset everything", () => {
  const s = createState();
  setWorkspace(s, ["a"], ws);
  setScopes(s, [1]);
  setPreview(s, { decisions: [] });
  setWorkspace(s, ["a", "b"], ws);
  assert.deepEqual([s.scopes, s.preview, s.selected.size], [[], null, 0]);
});

test("changing rules discards preview, selection and validation", () => {
  const s = createState();
  setWorkspace(s, ["a"], ws);
  setPreview(s, { decisions: [] });
  select(s, ["k"], true);
  setValidation(s, { token: "t", requiresAcknowledgement: false });
  setScopes(s, [1]);
  assert.deepEqual([s.preview, s.selected.size, s.validation], [null, 0, null]);
});

test("export needs a validation of exactly the current selection and the acknowledgement", () => {
  const s = createState();
  setWorkspace(s, ["a"], ws);
  setPreview(s, { decisions: [] });
  select(s, ["k1", "k2"], true);
  assert.equal(canExport(s), false);
  setValidation(s, { token: "t", requiresAcknowledgement: true });
  assert.equal(canExport(s), false, "acknowledgement required");
  s.acknowledged = true;
  assert.equal(canExport(s), true);
  select(s, ["k2"], false);
  assert.equal(canExport(s), false, "selection changed");
  assert.equal(s.validation, null);
});

test("steps open in order", () => {
  const s = createState();
  assert.deepEqual(stepsOpen(s), { 1: true, 2: false, 3: false, 4: false });
  setWorkspace(s, ["a"], ws);
  assert.deepEqual(stepsOpen(s), { 1: true, 2: true, 3: false, 4: true });
  setPreview(s, { decisions: [] });
  assert.equal(stepsOpen(s)[3], true);
});
