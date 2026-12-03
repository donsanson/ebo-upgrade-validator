# Unit 07: Binding Studio — all application bindings and similar-name matching

## Goal

Extend Binding Studio from Modbus-only workflows to the bindings an EBO application needs (internal variable ← IO point, alarm monitored variable, trend log point, program inputs, graphic slots), and match names that are not equal or normalized-equal but are clearly the same signal within the folder structure — always as reviewable proposals, never silently.

## Evidence (real exports, 2026-12-03)

Completed Application export of one AS-P (965 references): ~400 graphic slot references (points, alarms, external points), 54 alarm `MonitoredVariable` (EnumerationAlarm `_Flt` alarms read the IO point `Reliability`), 26 trend `LogPoint`, ~50 program inputs, 34 internal variable ← IO point, 18 Modbus → internal variable. A graphic exported alone with and without its 94 bindings shows the naming patterns: `X.Value` ← point `X`; `Fan.A.Status` ← `FanAStatus`; `AHU-01 Runtime` ← `Runtime` (equipment prefix); `X.Display.AlarmState` ← alarm `X_Alm` / `X_Flt` / `X_HiAlm`; `Fan.A.SI-AH0101-01A.Value` ← `.../EC FAN-A/SI-AH0101-01A`; some sources are on other controllers (external).

## Design

- Same safety rules as 4.0: proposals only within explicit rules, existing references preserved, unknown types never written, export after validation of the exact selection.
- New workflows are data in a scenario table (`scenarios.js`), so more can be added without changing the planner.
- Matching modes: `exact`, `normalized`, and new `similar`. Every decision records how it matched (`exact`, `normalized`, `context` = equipment/folder names removed, `segment` = last dotted segment, `similar` = token similarity with BMS abbreviations) and a score. `similar` matches are proposed only with a clear winner; otherwise the row is `ambiguous` and lists the candidates.
- The engineer can pick a candidate for any ambiguous/unmatched row; the choice is stored in the rule as an explicit map (destination key → source path) and survives mapping save/load.
- Folder structure counts: a candidate whose path shares the destination's equipment/folder names wins ties.

## Implementation

### Export location (bug fix)
Objects exported from a sub-folder are written under the server root in the file, but their references are relative to their real folder. 4.0 rejected such files ("Reference escapes root").
- `reader.js`: `location` option (real parent folder); unresolvable references are recorded in `doc.unresolved`, not fatal.
- `location.js`: infer the location of each export: (1) a root with the same name and type exists exactly once in another supplied export → its parent; (2) otherwise the container that resolves the most relative references to supplied objects; (3) otherwise the server root. The engineer can override it per file.
- `planner.js`: an object belongs to the export whose root containing it is deepest; the shallower export's copy is shadowed (reported), so a single-graphic export can be bound while the full Application export supplies the sources.

### Scenarios (`scenarios.js`)
| id | Destination (property) | Source (property) | Key |
|---|---|---|---|
| `io_to_iv` | AV/BV/MV `Value` | `io.point.*` input (`Value`); analog/binary must agree | point name (+ prefix/suffix rule) |
| `iv_to_io_output` | `io.point.*Output` `Value` | AV/BV (`Value`) | point name |
| `point_to_alarm` | `alarm.*` `MonitoredVariable` | value point (`Value`; `Reliability` for an EnumerationAlarm named `*_Flt` when the rule says `auto`) | alarm name without its alarm suffix (`_Alm`, `_Flt`, `_HiAlm`, `_LoAlm`, `_HiHiAlm`, `_LoLoAlm`, `_Alarm`) |
| `point_to_trend` | `trend.TLog` `LogPoint` | value point (`Value`) | trend log name |
| `point_to_program` | program declared inputs (`VariableReference="Application"`) | value point (`Value`); Boolean ↔ binary, numeric ↔ analog | input name |
| `point_to_graphic` | graphic `PropertyReference` slots (tab Bindings) | value point (`Value`) or, for `…AlarmState` slots, an `alarm.*` (`AlarmState`) | slot name without `.Value` / `.Display[.n].AlarmState` |
Value points = `server.point.*`, `io.point.*`, `modbus.point.*` (wrappers excluded), `bacnet` points by type prefix. Object links (Category, Task, Link, ShuntPoint, SetpointReference) stay out of scope.

### Matching (`similarity.js`)
Tokens: split on separators, camelCase and letter/digit runs; lower-case; abbreviations (sts=status, cmd=command, flt=fault, rst=reset, alm=alarm, sys=system, sp=setpoint, temp=temperature, …). Context tokens = names of the destination's folders/equipment inside the scope and of the destination object itself (for slots). Tiers and scores as in Design; `similar` requires score ≥ 0.6 and a margin ≥ 0.15 over the next candidate.

### Planner, suggestions, screen
- `Project.plan` dispatches new scenarios to a generic planner; legacy Modbus scenarios unchanged.
- Decisions carry `match: { method, score }` and `candidates` (top 5) for ambiguous/unmatched rows.
- Suggestions also offer one rule per new workflow and top-level destination folder (Alarms, Trend Log, Programs, Graphics, internal-variable folders for IO) when it would propose or confirm bindings.
- Screen: location column (inferred, editable) on step 1; new workflows, `similar` matching and alarm source property in the rule editor; match column and candidate picker in review.

## Verify when done

- [x] The single-graphic export loads (location inferred as `/…/Application/Graphics`) next to the full Application export, which it shadows.
- [x] Graphic "without bindings" + Application sources: every proposed binding equals the engineer's binding in the "with bindings" export (precision 100% for exact/normalized/context/segment, reported for similar); recall reported; unrelated names (e.g. `AHU-StartStop` ← `SysStartStopTrig`) are not proposed.
- [x] On the completed Application export, removing all alarm, trend, program-input and IV←IO references and re-planning rebuilds them: report exact rebuilds, wrong proposals must be 0 for non-`similar` methods.
- [x] Explicit candidate choice is stored in the rule, re-plans as `proposed`, and round-trips through the mapping file.
- [x] All existing tests still pass (Modbus results unchanged); `npm run check` passes.
