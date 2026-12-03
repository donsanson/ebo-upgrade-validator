# Unit 05: Binding Studio engine

## Goal

Port the Binding Studio 4.0 engine (`BINDING_STUDIO_4_TOOL_CONTEXT.md`, appendix A4–A11) to browser JavaScript in `src/tools/binding-studio/`, keeping every rule, status, message and guarantee, fixing the known bugs below, and proving it with the 4.0 tests ported to `node --test`, including site acceptance on the real B170 and DDC exports.

## Design

Replaces the 4.0 Python package + FastAPI router + HMAC token. On the platform everything runs in the tab, so:

| 4.0 server piece | Platform equivalent |
|---|---|
| `xml_reader.parse` (expat + ElementTree) | `reader.js` on `src/core/xml.js` |
| immutable workspace + digest | `Workspace` object built once from the added files (bytes + SHA-256), never mutated |
| HMAC validation token | `fingerprint(workspace digest, canonical rules, sorted selection)`; export recomputes and compares |
| `build_package_zip` (zipfile) | `buildPackage()` with JSZip; the ZIP is re-read and verified before it is returned |
| `audit.csv` endpoint | `auditCsv(report)` (UTF-8 with BOM) |
| `created_by` user | `shell.user` when auth exists; empty today |

Paths are arrays of name tokens; `pathKey(tokens)` = `/` + tokens.join('/'). Endpoints are `{ path, property }` keyed by `endpointKey`.

## Implementation

### domain.js
`absolute`, `pathText`, `pathKey`, `endpointKey`, `resolve(owner, reference, server)`, `relative(owner, source)`; scope defaults (`DEFAULT_SCOPE`), `scopeFromDict` (3.0 token lists and 4.0 `/A/B` strings), `scopeToDict`.

### reader.js
`readExport(bytes, name, id)` → Document `{ id, name, digest, server, version, runtime, exportMode, objects, bindings, types, roots }`. Same checks and messages as 4.0 `xml_reader.parse` (root `ObjectSet`, single metadata values, version consistency, export mode, one `ExportedObjects`, names, duplicate paths, duplicate properties). Objects keep `description` and plain property values; `<Types>` slots are read.

### matching.js
`matchKey(name, mode)` (exact | normalized: NFKC, lower-case, letters and digits only), `stripAffix`, `containerKey`.

### planner.js
`PAIRS`, `SCENARIOS`, `UPSTREAM`, `WARNING_CODES`, `QUALIFIED_VERSIONS`, `WRAPPERS`, `referenceAttributes(scope, property)`, class `Project` with `validate()` (iterative SCC), `reaches()`, `plan(scopes)` incl. device status; same decision statuses and reasons.

### suggest.js
`rankSuggestions(project)` exactly as 4.0 (`_affixes`, `_rank`, device status beside read scopes, local publishing).

### audit.js
`RULES` (25 codes: severity, category, message), `CATEGORIES`, `audit(project)` → `{ findings, coverage, checked, referencesChecked, objectsChecked, counts(), publishBlocked }`; `auditCsv(report)`.

### patcher.js
`patch(bytes, doc, edges)`: UTF-8 only; insert `<Reference …/>` into the existing `<PI>` or a new `<PI Name>` before `</OI>`; re-read the result and require references = original + selected; preservation audit: remove the added references (and any `<PI>` created for them) from the new tree and require `signature(old) === signature(new)`.

### service.js
`createWorkspace(files)` (files = `{name, bytes}`; dedupe identical digests; limits 20 files / 128 MB), `preview(ws, scopes)`, `renderSelection(ws, scopes, selected)` (re-plans from bytes; never trusts decisions passed in), `diffSelection` (unified diff built from the insertion offsets, 3 lines of context), `fingerprint`, `buildPackage(ws, scopes, selected, { acknowledge, user, token, JSZip })` → ZIP bytes (`NN_<name>_bound.xml`, `manifest.json`, `changes.diff`, `IMPORT_NOTES.txt`, `COMPLETE`), `mappingToJson` / `mappingFromJson`.

### Bug fixes (each with a failing test first)
1. **Documents keyed by file name.** In the browser two exports can have the same file name (different folders); 4.0 keyed documents by name, so a reference could be patched into the wrong file. Documents get a unique `id`; objects record the document id.
2. **Explicit name map ignored source prefix/suffix rules.** With `source_suffix` set, sources were indexed only by the stripped name, so a map entry naming the real source point never matched. Explicit entries now match the real source name first, then the stripped key.
3. **Duplicate documents reported twice.** Identical exports (same SHA-256) were skipped for objects but still validated, duplicating `version_not_qualified` / `standard_export_omits_bindings`. Duplicates are dropped once, at workspace creation, and reported as `duplicate_export_ignored` info.

## Dependencies

JSZip (already vendored) for the package; nothing new.

## Verify when done

- [ ] Ported synthetic tests pass: matching helpers, suffix rule, 3.0-identical defaults, reference settings validation, device status sharing a folder, explicit command output patching the Modbus export, ranked suggestions, mapping 3.0/4.0 forms, audit "every rule" counts and details, ZIP contents and gates, preservation of comments/PIs/attributes, partial selection needs upstream, tampered decision refused, cross-server refused, unsupported role, normalized/alias opt-in, external acknowledgement.
- [ ] Bug-fix tests 1–3 fail before and pass after.
- [ ] Site acceptance (skips without files): site A suggestions `{tcp_to_iv: 11, device_status_to_iv: 6}`, 6 with `_INT`, plan `{already_bound: 41, occupied: 18, unmatched: 1}`, 41/41 rebuilt exactly, audit counts as in 4.0 §11; site B 190/190 rebuilt + the 2 missing, package adds exactly 2 references, audit `{external_not_supplied: 57, unused_field_point: 2, duplicate_register: 1, register_differs_from_siblings: 1}` with the sibling-register finding; wiring rules 0 false positives; three mutation tests.
- [ ] Engine modules contain no DOM access; `npm run check` passes.
