# Tool: Binding Studio (`binding-studio`, engine 4.3)

## Purpose
From EBO WorkStation XML exports of one server: (1) propose the bindings an application needs — internal variables as the hub (fed by Modbus, IO, program outputs, any point; feeding Modbus local/outputs, IO outputs), alarm monitored variables, trend log points, program inputs, graphic slots, and copies of an old graphic's/program's bindings onto its replacement — in one reviewed step, writing only the selected `<Reference>` elements into copies of the exports; (2) validate every binding in the exports (25 rules).

## Origin
Port of Binding Studio 4.0 (Python + FastAPI + React; locations of the 4.0 spec/source and the desktop 3.0.0-rc1 app are in `context/local.md`) to browser JavaScript. Same rules, statuses and messages; HMAC token → SHA-256 fingerprint; disk export → ZIP download.

## Inputs / outputs
- In: `.xml` ObjectSet exports (Application + Modbus TCP client / RTU master / local, or a single graphic/program/folder exported alone). Special mode required to publish.
- Out: ZIP `EBO-binding-package-<UTC>.zip` = `NN_<file>_bound.xml`, `manifest.json`, `changes.diff`, `IMPORT_NOTES.txt`, `COMPLETE`; mapping JSON (3.0/4.0 format); validation CSV.

## Module map (`src/tools/binding-studio/`)
| File | Role |
|---|---|
| `domain.js` | Paths (token arrays), endpoints, `resolve`/`relative`, scope (rule) defaults and mapping conversion |
| `reader.js` | Hardened ObjectSet parse → Document (objects, references, values, `<Types>` slots, roots) on `src/core/xml.js` |
| `matching.js` | `matchKey` (exact/normalized), `stripAffix` (required affix), `containerKey` (loose, suggestions only) |
| `location.js` | `inferLocations`: real parent folder of an export written from a sub-folder (twin root object elsewhere → its parent; else the folder resolving most escaping refs) |
| `scenarios.js` | `GENERIC` scenario table (destinations, sources, candidate name, source property, optional `adjust`), graphic slot parser, alarm suffixes, `_Flt` → Reliability, program output tabs, copy aliases |
| `similarity.js` | Tokens + BMS abbreviations, `compareNames` tiers, equipment-word removal, folder proximity |
| `candidates.js` | `CandidateIndex.rank` (tag guard, equipment guard, ordering) and `choose` (clear winner or ambiguous) |
| `planner.js` | `PAIRS` + `GENERIC` = `SCENARIOS`, `Project` graph with shadowing (deepest export root owns an object), `validate()`, `plan(scopes)` → decisions with `rule`, `label`, `match`, `candidates` |
| `suggest.js` | `rankSuggestions`: every candidate rule is planned for real; affix detection; device status; local publishing; IO → IV; one rule per application workflow and top folder (similar matching) |
| `audit.js` | `RULES` (25) + `audit(project)` + `auditCsv` |
| `patcher.js` | PROTECTED. Insert references; audits: references = original + selected, removing them gives the original tree |
| `service.js` | Workspace, preview, `renderSelection` (re-plans), diff, fingerprint, `buildPackage`, mapping I/O, row helpers |
| `state.js` | Invalidation contract (files → reset; rules → drop preview/selection/validation; selection → drop validation) |
| `labels.js`, `steps.js`, `view.js`, `index.js` | Words/tones and `WORKFLOW_SECTIONS` (every scenario in one section; contract test), four step views, controller, mount |

## Workflows (`PAIRS`)
`tcp_to_iv` (AnalogInput→AV, BinaryInput/BinaryInputBitmask→BV; source under `modbus.network.TCPDevice`), `device_status_to_iv` (TCPDevice `Status`→BV "Device Status"), `iv_to_local` (AV/BV→Analog/BinaryValue under SlaveDevice; IV needs exactly one upstream), `iv_to_output` (BV→BinaryOutput, explicit only, never suggested). Statuses: proposed, already_bound, occupied, unmatched, ambiguous, upstream_not_established, unsupported_role, cycle.

## Application workflows (`GENERIC`, unit 07)
`io_to_iv` (IO input → AV/BV/MV), `iv_to_io_output` (AV/BV → IO output), `point_to_alarm` (alarm `MonitoredVariable` ← point named like the alarm without `_Alm/_Flt/_HiAlm/…`; EnumerationAlarm `_Flt` reads the IO point `Reliability` when the rule's source property is `auto`), `point_to_trend` (TLog `LogPoint`), `point_to_program` (declared inputs with `VariableReference="Application"`, Boolean ↔ binary), `point_to_graphic` (TGML `PropertyReference` slots: `X.Value` ← point X, `X.Display[.n].AlarmState` ← alarm X_Alm/X_Flt `AlarmState`). Object links (Link, Category, Task, ShuntPoint) are out of scope.

## Hub and copy (unit 08)
- Sections (rule editor): **Into internal variables** (tcp_to_iv, device_status_to_iv, io_to_iv, `program_output_to_iv`, `point_to_iv`), **Out to field devices** (iv_to_local, iv_to_output, iv_to_io_output), **Used by the application** (alarm, trend, program input, graphic), **Copy** (`copy_bindings`).
- `program_output_to_iv`: candidates are (program, output) pairs from the `Outputs` (Function Block) / `OutVarTab` (Script) tabs; Property = output name; Boolean ↔ BV. `point_to_iv`: any value point (BACnet, IO, other IV) → IV of the same name. `point_to_program`: an input named like an alarm (…Alm/Alarm/Flt/Fault) reads an alarm's `BasicEvaluationState`.
- `copy_bindings`: source = reference object(s), destination = new object(s) (graphics, programs; may not contain each other). Candidates are the reference's bindings, named by slot key; each new slot takes the same source object + property. Alarm slots take alarm sources only. With similar matching, a reference slot whose element (`Start Stop` of `Start Stop.SysCmd`) is unique also answers to the element: method `element`, score 0.8, review.
- Leading zeros: tier `numbers` (0.92, similar mode, strong): `P-002` = `P-02`.
- Overlap: rules are planned Modbus reads → other variable feeders → copy → the rest; for application workflows a later rule only decides destinations an earlier rule left unmatched/ambiguous (decision tagged with the later rule). Modbus rules keep the 4.0 overlap error.
- Explicit choice: `/full/path` or `/full/path#Property` (program outputs, copies); candidates show `path#Property`.
- Suggestions add `program_output_to_iv` per top folder and one copy rule per graphic/program with free slots (bound object of the same kind with ≥ 3 shared slot names, only if it proposes something).

## Export location and shadowing
An object exported from a sub-folder is written under the server root but its references are relative to its real folder. The location is inferred in passes (an export that will itself move is not evidence until placed; step 1 shows how) and the engineer can type another one; a location not on the server is refused and the previous one kept. When two exports contain the same object, the export whose root is deepest owns it (the other copy is shadowed and listed), so references are written into the dedicated export.

## Matching
Modes `exact`, `normalized`, `similar`. Tiers: exact 1.0, normalized 0.95, context 0.9 (equipment/folder words removed), segment 0.88 (last dotted part), similar 0.6–0.85 (token containment or Jaccard ≥ 0.5, no role-word difference, single letters must match). Names with digits after removing equipment words are tags and never match loosely. A generic name (no digits) must come from a source under the destination's equipment folder. Strong tiers: nearest folder wins; similar: score wins with a 0.15 margin, else ambiguous with candidates. The engineer picks a candidate in the row drawer → stored in the rule's `name_map` as `[destination key, "/full/source/path"]` (round-trips through the mapping file).

## Never
Overwrite/remove/move an existing reference; treat a missing `Property` as `Value`; auto-apply suggestions; propose outside `PAIRS`; change `patcher.js` without its tests.

## Bugs fixed vs 4.0
Documents keyed by unique id (same file names no longer collide); explicit name map works with source prefix/suffix; identical export added twice is ignored once; several references into one self-closing element merge into one edit; diff shows only changed lines.

## Tests and data
- `test/binding-engine.test.mjs` (4.0 + 3.0 regression, bug fixes, diff), `test/binding-state.test.mjs`, `test/xml.test.mjs`, `test/binding-site.test.mjs` (real exports, skipped if absent; `BS_FIXTURES` env var, default `~/Downloads`).
- `test/binding-general.test.mjs` (unit 07: tiers, slots, location + shadowing + patching into the graphic export, escaping refs, each application workflow, explicit choice).
- `test/binding-hub.test.mjs` (unit 08: copy tiers, alarm vs value, overlap guard, program outputs, alarm inputs, ordered overlap, `#Property`, copy suggestion, location passes, references above the server, workflow sections contract).
- Real site exports (not in git): SITE_A (Application + 3 Modbus exports, 7.1.1.132), SITE_B (Application + TCP client with 4 identical meters, 7.1.2.171), SITE_C (completed Application + Modbus + one AHU graphic exported with and without bindings, 7.1.1.132), SITE_D (Application + Graphics folder + an old graphic with bindings and its new replacement, 7.1.1.132; kept in `.local-test/site-d`). File names and expected numbers: `context/local.md`.

## Status / limits
Engine + screen done (units 05–08). SITE_D copy: 5 proposed (2 exact, 1 normalized, 1 leading zeros, 1 element), 3 already bound, 1 occupied, 3 unmatched; written file validated. Measured on SITE_C with similar matching: AHU graphic 61/61 proposals equal to the engineer's bindings (0 wrong; the rest are external BACnet sources, Link objects, or ambiguous `_Alm`/`_Flt` pairs left to the engineer); rebuilding the Application: graphics 105/105, trends 25/26, alarms 37/43, program inputs 41/43 (differences are engineer choices names cannot predict). Not verified: WorkStation import of a package produced by the web version; EBO versions other than 7.1.1.132 / 7.1.2.171.
