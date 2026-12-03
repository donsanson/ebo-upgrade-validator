# Tool: Binding Studio (`binding-studio`, engine 4.1)

## Purpose
From EBO WorkStation XML exports of one server: (1) bind Modbus points to internal variables (and publish/command) in one reviewed step, writing only the selected `<Reference>` elements into copies of the exports; (2) validate every binding in the exports (25 rules).

## Origin
Port of Binding Studio 4.0 (Python + FastAPI + React; locations of the 4.0 spec/source and the desktop 3.0.0-rc1 app are in `context/local.md`) to browser JavaScript. Same rules, statuses and messages; HMAC token → SHA-256 fingerprint; disk export → ZIP download.

## Inputs / outputs
- In: `.xml` ObjectSet exports (Application + Modbus TCP client / RTU master / local). Special mode required to publish.
- Out: ZIP `EBO-binding-package-<UTC>.zip` = `NN_<file>_bound.xml`, `manifest.json`, `changes.diff`, `IMPORT_NOTES.txt`, `COMPLETE`; mapping JSON (3.0/4.0 format); validation CSV.

## Module map (`src/tools/binding-studio/`)
| File | Role |
|---|---|
| `domain.js` | Paths (token arrays), endpoints, `resolve`/`relative`, scope (rule) defaults and mapping conversion |
| `reader.js` | Hardened ObjectSet parse → Document (objects, references, values, `<Types>` slots, roots) on `src/core/xml.js` |
| `matching.js` | `matchKey` (exact/normalized), `stripAffix` (required affix), `containerKey` (loose, suggestions only) |
| `planner.js` | `PAIRS` capability table, `Project` graph, `validate()` (cycles, multiple writers, external, version, Standard), `plan(scopes)` → decisions |
| `suggest.js` | `rankSuggestions`: every candidate rule is planned for real; affix detection; device status; local publishing |
| `audit.js` | `RULES` (25) + `audit(project)` + `auditCsv` |
| `patcher.js` | PROTECTED. Insert references; audits: references = original + selected, removing them gives the original tree |
| `service.js` | Workspace, preview, `renderSelection` (re-plans), diff, fingerprint, `buildPackage`, mapping I/O, row helpers |
| `state.js` | Invalidation contract (files → reset; rules → drop preview/selection/validation; selection → drop validation) |
| `labels.js`, `steps.js`, `view.js`, `index.js` | Words/tones, four step views, controller, mount |

## Workflows (`PAIRS`)
`tcp_to_iv` (AnalogInput→AV, BinaryInput/BinaryInputBitmask→BV; source under `modbus.network.TCPDevice`), `device_status_to_iv` (TCPDevice `Status`→BV "Device Status"), `iv_to_local` (AV/BV→Analog/BinaryValue under SlaveDevice; IV needs exactly one upstream), `iv_to_output` (BV→BinaryOutput, explicit only, never suggested). Statuses: proposed, already_bound, occupied, unmatched, ambiguous, upstream_not_established, unsupported_role, cycle.

## Never
Overwrite/remove/move an existing reference; treat a missing `Property` as `Value`; auto-apply suggestions; propose outside `PAIRS`; change `patcher.js` without its tests.

## Bugs fixed vs 4.0
Documents keyed by unique id (same file names no longer collide); explicit name map works with source prefix/suffix; identical export added twice is ignored once; several references into one self-closing element merge into one edit; diff shows only changed lines.

## Tests and data
- `test/binding-engine.test.mjs` (4.0 + 3.0 regression, bug fixes, diff), `test/binding-state.test.mjs`, `test/xml.test.mjs`, `test/binding-site.test.mjs` (real exports, skipped if absent; `BS_FIXTURES` env var, default `~/Downloads`).
- Real site exports (not in git): two projects, SITE_A (Application + 3 Modbus exports, 7.1.1.132) and SITE_B (Application + TCP client with 4 identical meters, 7.1.2.171). File names, locations and expected numbers: `context/local.md`.

## Status / limits
Engine + screen done (unit 05/06). Not verified: WorkStation import of a package produced by the web version; EBO versions other than 7.1.1.132 / 7.1.2.171.
