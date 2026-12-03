# Unit 08: Binding Studio — internal variables as the hub, copy bindings from a reference

## Goal

Cover every way an EBO application binds through internal variables, and let an engineer carry the bindings of an existing object (an old graphic or program) over to its replacement, even when the new object's slot names differ slightly. Screens and texts describe all workflows, not Modbus only.

## Evidence (real exports, 2026-12-03)

One AS-P (7.1.1.132): the Application export (342 references), a Graphics folder export, an old heat exchanger graphic with its 12 references and a new heat exchanger graphic (12 slots, 4 bound). Patterns found besides unit 07: internal variable ← program output (Function Block `Outputs` tab, Script `OutVarTab`), script input ← alarm `BasicEvaluationState`, graphic slots that differ only by separators or leading zeros (`P.02.Fail` / `P-02.Fail`, `P-002.Sts` / `P-02.Sts`), or by member name (`Start Stop.Value` / `Start Stop.SysCmd`).

## Design

Internal variables are the hub. Everything that feeds them, and everything that reads them, is a workflow:

| Section | Workflows |
|---|---|
| Into internal variables | Modbus read, Modbus device status, IO input, program output (new), any point: BACnet, another variable (new) |
| Out to field devices | Modbus local (publish), Modbus output, IO output |
| Used by the application | Alarm, trend log, program input (now also alarm state for inputs named like alarms), graphic |
| Copy | Copy bindings from a reference object (new) |

- **Copy bindings** (`copy_bindings`): source = the reference object (or a folder of them), destination = the new object (or folder). Each bindable slot of the new object (graphic `PropertyReference`, program input) takes the binding of the reference slot with the same name (exact, normalized, leading zeros ignored), or — with similar matching, for review — of the only reference slot of the same element (`Start Stop.Value` ← `Start Stop.SysCmd`). The new reference points at the same object and property, written relative to the new object. Alarm slots only take alarm sources, value slots only value sources. Reference and new object may not contain each other.
- **Overlapping rules** (application workflows): rules are planned in a fixed order (Modbus reads, other rules that feed variables, copy rules, the rest). A later rule only decides destinations an earlier rule left unmatched or ambiguous; a decided destination is never changed. Modbus rules keep the 4.0 rule (overlap is an error).
- **Explicit choices** may name a property: `/full/path#Property` (program outputs, copied bindings), stored in the rule and the mapping file.
- **Export location**: inference runs in passes; an export that will itself move is not used as evidence until it is placed. Relative references cannot climb above their server.
- Suggestions: one program output → internal variable rule per top folder; one copy rule per graphic/program with unbound slots, from the bound object of the same kind sharing the most slot names (at least 3), when it would copy something.
- Screen: workflow select grouped by section; texts name all workflows.

## Verify when done

- [x] New heat exchanger graphic + old graphic + Application + Graphics exports: all four placed in their real folders; the copy rule is suggested; it proposes 5 bindings (2 exact, 1 normalized, 1 leading zeros, 1 element for review), each reading the source the old graphic reads; 3 already bound, 1 occupied (an alarm slot bound to a value is preserved), 3 unmatched. Names: `context/local.md`.
- [x] The written file adds only those references; read back alone at its location it resolves every reference.
- [x] Unit tests: copy (exact/normalized/zeros/element, alarm vs value, no overlap), program output → variable, alarm → script input, overlapping rules fill only open destinations, `#Property` explicit choice, location passes, references above the server are unresolved.
- [x] All earlier tests pass (Modbus 4.0 numbers unchanged); `npm run check` passes; browser check on the real files.
