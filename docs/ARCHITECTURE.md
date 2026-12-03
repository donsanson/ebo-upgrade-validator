# Architecture

BMS Tools is a static, client-side web app. Every tool runs in the browser tab; nothing is uploaded and there is no backend. The same engine code also runs under Node for the CLI and the tests.

```
index.html ──► src/shell/main.js ──► src/shell/registry.js ──► src/tools/<id>/index.js  (mount)
                     │                                              │
                     └──── src/core/ (shared) ◄─────────────────────┘
```

## Layers

| Layer | Folder | Rules |
|---|---|---|
| Shell | `src/shell/` | Header navigation, hash routing (`#/tools/<id>`), tool loading. Knows nothing about any tool's internals. |
| Core | `src/core/` | Code more than one tool can use: `.xbk` archive reading (`xbk.js`), the object/property/binding model (`model.js`), value helpers (`util.js`), Excel styling (`excel.js`), DOM helpers (`dom.js`), icons (`icons.js`), library loading (`env.js`). No DOM access except in `dom.js`, `icons.js` and `env.js`. |
| Tools | `src/tools/<id>/` | One folder per tool. A tool may import from `src/core/`, never from another tool. |
| Styles | `assets/css/` | `tokens.css` (every colour, size and duration) → `base.css` → `components.css` (shared UI) → `shell.css` → `tools/<id>.css`. |

## Upgrade Validator data flow

```
.xbk (ZIP) ─openBackup()─► SQLite + UDT files ─loadSnapshot()─► snapshot
                                                                  │
before snapshot + after snapshot ─compareSnapshots()─► result ────┤
                                                                  ├─ checklist.js  → result.checklist (18 items + additional)
                                                                  ├─ points.js     → result.points (one row per point)
                                                                  ├─ report.js     → Excel workbook
                                                                  └─ view.js       → screen
```

- `compare.js` matches objects (by path, then letter case, then a unique move), compares every property's effective value (configured value or type default), every binding and the content of every program and graphic, and assigns severities.
- `checklist.js` evaluates the check list from the result only. Each criterion is a data entry `{ no, group, text, evaluate(ctx) }`, so criteria can be changed without touching the UI or the report.
- `points.js` rolls up, per point, its settings, value, forcing and bindings.

## Engine and browser

The engine never imports libraries itself. It receives `env = { SQL, JSZip, gunzip }`:

- browser: `src/core/env.js` loads the vendored copies in `vendor/`
- Node: `scripts/node-env.mjs` loads them from `node_modules/`

## Security

- Content-Security-Policy in `index.html`: `default-src 'self'`, no inline script or style, `connect-src 'self'`.
- All dynamic markup goes through the `html` tagged template in `src/core/dom.js`, which escapes every interpolated value unless it is explicitly wrapped in `raw()`.
- No backup data is written to storage; closing the tab discards it.
