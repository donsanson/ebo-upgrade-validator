# Unit 06: Binding Studio screen

## Goal

Register Binding Studio as a separate platform tool at `#/tools/binding-studio` and give it the four-step workflow of 4.0 (Project & inventory → Binding rules → Review & export → Validate all bindings) in the platform design system, driven by the unit 05 engine, with ZIP, CSV and mapping downloads.

## Design

- Platform shell, green band "Binding Studio", chip "Runs locally".
- Step bar at the top of the main column: four numbered steps, `aria-current="step"` on the active one; steps unlock in order (2 and 3 need files; 3 needs a preview; 4 needs files only). A step bar, not tabs, because the steps are a workflow.
- Components: `.panel`, `.btn`, `.check`, `.input`/`.select`, `table.data`, `.badge`, `.alert`, `dialog.drawer`, `.empty`, `.progress` (see `ui-context.md`). Tool classes prefixed `bs-`, stylesheet `assets/css/tools/binding-studio.css`.
- Signature, the binding ledger: in review, each row reads `source → destination` with the exact `<Reference>` it will write in the drawer; status counters at the top are filter buttons (`aria-pressed`).
- Tones: proposed = info, already bound = ok, occupied = neutral, unmatched/ambiguous = warning, upstream missing/cycle/unsupported = error. Severity: blocker/error = error, warning = warning, info = info.

## Implementation

### Registration
`src/shell/registry.js` entry `{ id: 'binding-studio', name: 'Binding Studio', summary, icon: 'link' }`; `src/tools/binding-studio/index.js` exports `mount`; new icon `link` in `src/core/icons.js`; stylesheet linked in `index.html`.

### State and invalidation (`state.js`)
Single state object: `workspace`, `scopes`, `preview`, `selected` (Set of endpoint keys), `validation` (`{ token, diff, count, requiresAck }`), `acknowledged`, `audit`. Rules:
- new files → new workspace; everything else resets;
- rules changed → preview, selection, validation discarded;
- selection changed → validation discarded;
- export enabled only when `validation.token === fingerprint(current)` and, when warnings exist, `acknowledged`.

### Step 1: Project & inventory
Drop zone for multiple `.xml` exports (add more, remove one, clear). Per export: file, server, version, mode (Special/Standard), objects, references, types. Totals and graph issues (blockers/warnings). Errors per file are shown, valid files kept. Primary actions: "Continue to binding rules", "Validate all bindings".

### Step 2: Binding rules
- Suggestions: "Find suggestions" → table (workflow, confidence badge, source, destination, evidence, Add); "Add all".
- Rule editor: workflow, matching, source and destination container (searchable input with datalist of containers; devices only where the workflow requires), details for prefix/suffix, name map, DeltaFilter / Retransmit / TransferRate, status point name.
- Rules table: summary, Edit, Remove. Load / save mapping (`.json`, 3.0 and 4.0 forms).
- "Build binding preview" → step 3. Scope errors are shown in an alert, preview not built.

### Step 3: Review & export
Status counters (filter), text filter, status select, "Select proposals in view", "Clear selection", table (include checkbox for proposed only, status badge, destination, source, reason), 400 rows + show more, drawer with full paths, reference, settings, existing input, consumers. "Validate selection" → diff view (+/- lines coloured) and acknowledgement checkbox when warnings; "Export package" downloads `EBO-binding-package-<UTC>.zip`.

### Step 4: Validate all bindings
Summary by severity, references checked per category (with counts with findings), filterable findings table (severity, category, code, path, property, message, expected/related), coverage table for graphics/programs (declared, bound, unbound names), "Download CSV".

## Dependencies

None new (JSZip already vendored).

## Verify when done

- [ ] Real site B exports: upload → 2 files, 724 objects, 496 references; suggestions 4; preview 190 already bound + 2 proposed; validate → diff with 2 added references; acknowledgement gates export; ZIP downloads and contains the bound XML.
- [ ] Changing a rule clears preview/selection/validation; changing the selection disables export until validated again.
- [ ] Validation step shows `register_differs_from_siblings` for the meter with the wrong register and CSV downloads.
- [ ] Keyboard: step bar, tabs/filters, table rows (Enter opens drawer), checkboxes; visible focus.
- [ ] No horizontal page scroll at 375 px; no console errors; `npm run check` passes.
