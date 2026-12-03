# Progress Tracker

Update this file after every meaningful implementation change.

## Current Phase

- Binding Studio integrated (units 04–06 done). Platform v2.1.0.

## Current Goal

- Port Binding Studio 4.0 into the platform as a separate tool that runs in the browser, matching the platform design, with its known bugs fixed.

## Completed

- Unit 01 — Upgrade Validator 1.0 (2026-12-02): `.xbk` comparison, Excel report, CLI, hosted on GitHub Pages.
- Unit 02 — Platform shell + Upgrade Validator 2.0 (2026-12-03): registry/router, design system (green #169E49 / white, wizard logo), 18-item check list, per-point roll-up, ESLint/Prettier/CI/Dependabot. Verified on two real upgrade projects (matches manual review).
- Unit 03 — Context system (2026-12-03): `CLAUDE.md`, six context files, build plan, specs 04–06; `docs/` merged into `context/`.

- Unit 04 — Safe XML core (2026-12-03): `src/core/xml.js` (strict scanner with offsets, DTD/entity refusal, limits, signature), `src/core/hash.js`. 5 tests. Parses a 15 MB real export in ~0.2 s.
- Unit 05 — Binding Studio engine (2026-12-03): `src/tools/binding-studio/{domain,matching,reader,planner,suggest,audit,patcher,service}.js`. 25 engine tests (4.0 + 3.0 regression + 3 bug fixes) and 10 site tests on two real projects' exports all pass with the 4.0 numbers.

- Unit 06 — Binding Studio screen (2026-12-03): registered at `#/tools/binding-studio`; four steps (project, rules, review & export, validate all) in the platform design; state contract tests; verified in the browser on site B exports (724 objects / 496 refs, 4 suggestions, 190 already bound + 2 proposed, diff with exactly 2 changed lines, export gated by validation + acknowledgement, audit with the sibling-register finding, no horizontal scroll at 375 px, no console errors). Upgrade Validator re-checked unchanged.
- Context efficiency (2026-12-03): `CLAUDE.md` start-here page, `context/tools/<id>.md` per tool, `context/local.md` (git-ignored) for site data and machine paths, registry contract test (`test/registry.test.mjs`).

## In Progress

- None.

## Next Up

- Site test: import a Binding Studio package produced by the web version into a WorkStation/PCT copy (offline checks pass; live import not yet verified).
- Decide the next tool (candidates in `context/local.md`), or start the backend foundation (unit 07) when ready.

## Later (scaling, recorded 2026-12-03)

- Units 07–09 in the build plan: backend + database, enterprise auth (admin/engineer), AI integration layer (multi-provider + local models, tool calling, guardrails, agent harness, server-side API keys). Requirements are in `architecture.md` → "Scaling plan". Rule for every change until then: adding or upgrading anything must not break existing tools (each tool's tests gate CI).

## Open Questions

- Backend/auth (units 07–08): hosting choice and identity provider for the admin and engineer roles? GitHub Pages cannot enforce access; a server or an identity-aware host is needed.
- AI (unit 09): which providers and local runtime to support first, and which tasks the AI may perform?
- `script2fbd` / `S2FB_TOOL_CONTEXT.md` exists in the BMS Tools folder: is it a future platform tool?
- Binding Studio has been verified offline only; WorkStation import of a package from the web version still needs a site test.

## Architecture Decisions

- 2026-12-02 — Client-side only, static hosting: project files never leave the browser (privacy, no server to run).
- 2026-12-03 — Multi-tool shell with a registry; tools are isolated folders that import only `src/core/`.
- 2026-12-03 — Binding Studio engine ported from Python to browser JavaScript instead of hosting the 4.0 FastAPI backend: keeps the "files never leave the browser" invariant and static hosting. The HMAC token becomes an in-memory fingerprint of (files, rules, selection).
- 2026-12-03 — Own strict XML scanner (`src/core/xml.js`) instead of `DOMParser`: needs byte-exact offsets for patching, must refuse DTD/entities, and must run in Node tests.
- 2026-12-03 — Identity reaches tools only through the `shell` argument so auth can be added later without changing tools.

## Session Notes

- Real test data (not in git) and machine paths: `context/local.md` (git-ignored). Browser copies go in `.local-test/`.
- Repo stays public (GitHub Pages on the free plan); revisit when moving hosting.
