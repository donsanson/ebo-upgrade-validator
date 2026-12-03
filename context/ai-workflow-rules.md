# AI Workflow Rules

## Approach

Build this project incrementally with a spec-driven workflow. The context files define what to build, how to build it and where the project stands. Implement against the spec of the current unit in `context/specs/`; do not infer or invent behaviour. Apply the Karpathy guidelines: think before coding (state assumptions, surface trade-offs), simplicity first, surgical changes, goal-driven execution with verifiable checks.

## Context Efficiency

- The context files are the project memory. A new chat must be able to continue from `CLAUDE.md` + `context/` alone, without the previous conversation.
- Read only what the task needs: `CLAUDE.md` → `progress-tracker.md` → the relevant `context/tools/<id>.md` and spec. Open source files only after that.
- After each unit, write down in the context files anything a fresh session would otherwise have to rediscover (file locations, commands, test data, decisions, gotchas). Keep each file short and factual; link instead of repeating.
- Each tool has one compact `context/tools/<id>.md`: purpose, inputs/outputs, module map, rules/invariants, tests and test data, status, known limits.

## Scoping Rules

- Work on one build unit at a time.
- Prefer small, verifiable increments over large speculative changes.
- Do not combine unrelated system boundaries (shell, core, a tool's engine, a tool's screen) in one step unless the spec says so.
- Do not touch another tool while working on one.

## When to Split Work

Split an implementation step if it combines:

- engine rules and screen layout;
- changes to `src/core/` and to a tool;
- behaviour not clearly defined in the context files or spec.

If a change cannot be verified end to end quickly, the scope is too broad: split it.

## Handling Missing Requirements

- Do not invent product behaviour that is not in the context files or the spec.
- If a requirement is ambiguous, resolve it in the relevant context file before implementing.
- If a requirement is missing, add it as an open question in `progress-tracker.md` and ask the user when it blocks the work.

## Protected Files

Do not modify unless explicitly instructed:

- `vendor/*` (third-party builds; refresh only with `npm run vendor`).
- `assets/brand/*` (brand assets supplied by the user).
- `src/tools/upgrade-validator/*` while working on another tool.
- Binding Studio `patcher.js`: change only with its preservation tests re-run and passing.

## Keeping Docs in Sync

Update the relevant context file whenever implementation changes:

- system architecture, boundaries or invariants → `architecture.md`;
- tokens, components or layout → `ui-context.md`;
- conventions → `code-standards.md`;
- feature scope → `project-overview.md`;
- user-facing behaviour → `README.md` and `CHANGELOG.md`.

## Before Moving to the Next Unit

1. The unit works end to end within its spec (checked in the browser for screens).
2. No invariant in `architecture.md` was violated.
3. `npm run check` passes (lint, format, tests).
4. `progress-tracker.md` reflects the completed work and any new decisions or open questions.
