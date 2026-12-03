# Tool: Upgrade Validator (`upgrade-validator`, v2)

## Purpose
Prove an SBO → EBO server upgrade lost nothing: compare the `.xbk` backup taken before with the one taken after, fill in the 18-item Database Validation Check List, export an Excel report.

## Inputs / outputs
- In: two `.xbk` backups of the same server (ZIP: `Configuration/configuration.db` SQLite + `UDT/` program/graphic files + marker files like `1.9.2.45.serverrevision`, `_Site_Servers_AS1.servername`).
- Out: screen (verdict, check list, explorer tabs) and Excel report (`Database Validation` sheet first, then Checklist Evidence, Summary, Issues, Points, IO Points, Objects, Properties, Bindings, Programs & Graphics, Code Differences, Unresolved References). CLI: `node scripts/cli.mjs before.xbk after.xbk report.xlsx`.

## Module map (`src/tools/upgrade-validator/`)
| File | Role |
|---|---|
| `compare.js` | Match objects (path → case → unique move), compare effective property values, bindings, program/graphic content; severities; verdict |
| `checklist.js` | `CHECKLIST` (18 items) + `ADDITIONAL` (A1–A4) as data `{no, group, text, evaluate(ctx)}` → OK / NOK / Site test / N/A |
| `points.js` | One roll-up row per point (IO, AV/BV, BACnet/Modbus points) |
| `report.js` | ExcelJS workbook (styles from `src/core/excel.js`) |
| `view.js`, `tables.js`, `index.js` | Screen, explorer column definitions, mount |
Shared: `src/core/xbk.js` (open backup), `src/core/model.js` (snapshot: objects, effective values, bindings, content), `src/core/util.js`.

## Key facts / rules
- DB tables: ObjectInstance (tree via ParentId; server root `NAME='~'`), PropertyInstance, ConfiguredVariableValue, ForcedVariables, BindingEntry (SubjectId consumer ← TargetId source), ObjectInstancePath, Property (type defaults), Unit, EnumItem.
- SBO stores booleans 1/0 and enums as numbers; EBO stores True/False and names → compare raw keys.
- Values written by a binding are live (Info); properties empty before and filled by EBO are Info; hardware identity (serial, MAC, FullPath…) is Info.
- `private.C…` program types become `udt.x.y` in EBO: content is compared, not the type name. b3 controller scripts (`bacnet.b3.script.*`) are Script Programs.
- Check list item 9 (simulate programs) is always "Site test". Modbus items 13–17 are N/A when the server has no Modbus objects outside `/System`.
- System folder severities are lowered one level.

## Tests and data
- `test/engine.test.mjs`, `test/checklist.test.mjs` (synthetic backups from `test/fixture.mjs`).
- Real backups (not in git): two upgrade projects; locations and expected check-list results in `context/local.md`.

## Status / limits
Done (v2.0.0). Compares stored configuration, not live values; history databases not compared; checked on SBO 1.9 → EBO 7.1 AS-P/AS-P-3.
