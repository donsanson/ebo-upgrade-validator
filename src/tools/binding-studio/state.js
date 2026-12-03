// Screen state and the invalidation contract (4.0 ui/src/state.ts):
//   new files       -> new workspace, everything else resets;
//   rules changed   -> preview, selection and validation are discarded;
//   selection changed -> validation is discarded;
//   export only when the validated selection equals the current one and, when
//   warnings exist, the acknowledgement is ticked.
// Pure functions over a plain object; the screen re-renders after each change.

export function createState() {
  return {
    step: 1,
    files: [],
    workspace: null,
    scopes: [],
    suggestions: null,
    preview: null,
    selected: new Set(),
    validation: null,
    acknowledged: false,
    audit: null,
  };
}

export function setWorkspace(state, files, workspace) {
  Object.assign(state, createState(), { step: state.step, files, workspace });
  if (!workspace?.documents.length) state.step = 1;
}

export function setScopes(state, scopes) {
  state.scopes = scopes;
  state.preview = null;
  state.selected = new Set();
  state.validation = null;
  state.acknowledged = false;
}

export function setPreview(state, preview) {
  state.preview = preview;
  state.selected = new Set();
  state.validation = null;
  state.acknowledged = false;
}

export function select(state, keys, on) {
  for (const k of keys) on ? state.selected.add(k) : state.selected.delete(k);
  state.validation = null;
  state.acknowledged = false;
}

export const selectionKey = (selected) => [...selected].sort().join("\n");

export function setValidation(state, validation) {
  state.validation = { ...validation, selectionKey: selectionKey(state.selected) };
  state.acknowledged = false;
}

export function canExport(state) {
  const v = state.validation;
  return Boolean(
    v && v.selectionKey === selectionKey(state.selected) && state.selected.size && (!v.requiresAcknowledgement || state.acknowledged),
  );
}

/** Which steps can be opened now. */
export function stepsOpen(state) {
  const files = Boolean(state.workspace?.project);
  return { 1: true, 2: files, 3: files && Boolean(state.preview), 4: files };
}
