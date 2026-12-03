# Code Standards

## General

- Keep modules small and single-purpose; no hand-written file over 1,000 lines.
- Minimum code that solves the problem: no speculative options, no abstractions for one use (Karpathy guidelines).
- Fix root causes; do not layer workarounds.
- Every changed line traces to the current unit's spec.
- Names say what the thing is in the engineer's words (`decisions`, `findings`, `references`), not generic (`data`, `items`).

## JavaScript

- ES modules, ES2023, `"type": "module"`. No TypeScript, no build step.
- `const` by default; no `var`; `===` (ESLint `eqeqeq: smart`).
- Public functions and data shapes are documented with a short JSDoc comment (`@param`, `@returns`).
- Validate untrusted input at the boundary (file bytes, mapping JSON) and fail with a message the engineer can act on.
- Engine modules are pure: no DOM, no `window`, no network, no clock or randomness unless passed in.
- Errors meant for the user are `Error` with a readable message; programming errors are left to throw.
- Prefer plain objects and `Map`/`Set`; freeze shared tables (`Object.freeze`).
- Paths of objects are arrays of name tokens; compare/key them with `pathKey()` from the tool's domain module.

## Shell and tools

- A tool exports `mount(container, shell)` and returns an unmount function that removes its listeners and releases memory.
- A tool receives everything from the platform through `shell` (band, version; later user/roles).
- Screens render with `html`` `` templates and `render()`; never assign untrusted strings to `innerHTML`.
- Long work yields to the UI (`await` between phases) and reports progress in a `role="status"` region.

## Styling

- Use tokens from `assets/css/tokens.css`; no hex values or raw durations in tool CSS.
- Reuse components from `components.css`; tool CSS only adds layout and tool-specific pieces with the tool prefix.
- Follow the radius scale and states in `ui-context.md`; every interactive element has a visible focus style.
- No inline `style` attributes (blocked by CSP); set dynamic sizes through classes or CSSOM.

## Data and Storage

- Project data stays in memory in the tab; nothing in localStorage/IndexedDB.
- Outputs are generated in memory and offered as downloads.
- Never commit real backups, exports, extracted databases or reports; local test files go in `.local-test/`.

## Tests

- Every engine rule has a test. Bug fixes start with a failing test.
- Fixtures are generated in code (`test/fixture.mjs`, `test/xml-fixture.mjs`).
- Site acceptance tests read real exports from `BS_FIXTURES` (default `~/Downloads`) and skip when they are absent.

## File Organization

- `src/core/` — shared, tool-agnostic modules.
- `src/shell/` — router, registry.
- `src/tools/<id>/` — `index.js`, engine modules, `view.js`, report/export modules.
- `assets/css/tools/<id>.css` — tool stylesheet.
- `test/<area>.test.mjs` — tests.
- `context/specs/NN-name.md` — one spec per build unit.
