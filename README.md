# EBO Upgrade Validator

Validate a Building Operation server upgrade (for example **SmartStruxure 1.9 → EcoStruxure Building Operation 7.x**) by comparing the server backup taken **before** the upgrade with the one taken **after** it.

Drop in the two `.xbk` files and the validator checks every object, property value, binding, program and graphic. It shows a side-by-side result in the browser and exports a full **Excel report** with every mismatch highlighted.

> **Your backups never leave your computer.** The page reads the `.xbk` files with JavaScript inside the browser tab. There is no upload, no server-side processing, no analytics and no third-party scripts (all libraries are bundled in `vendor/`). The page's Content-Security-Policy blocks outgoing connections.

## What it checks

| Area | How |
|---|---|
| **Objects** | Every object under the server (Application, IO Bus, System, …) is matched by path. Reports objects missing after the upgrade, objects added, objects moved, type changes and description changes. |
| **Property values** | Every configured property is compared with its effective value on the other side (configured value or type default). Units, enumerations (e.g. `In2`), timestamps and references are decoded, and float/double storage differences are tolerated. |
| **Variables** | Stored values of AV/BV/MV and program variables, plus **forced/overridden** values. |
| **Bindings** | Every binding (bound property → source object/property) is compared, including ones that no longer resolve. |
| **Script programs** | The script source is decoded from the backup and compared line by line. Differences are shown as a code diff. |
| **Function block programs** | Program files (AUT/BIN/mapping) are compared byte for byte, and text files line by line. The user-defined inputs/outputs are compared too. |
| **Graphics (TGML)** | Graphic content is compared. |
| **IO points** | A dedicated side-by-side sheet showing module, channel, electrical range, engineering range and unit before vs after. |
| **Unresolved references** | Paths that bindings point to but that don't exist on the server. |

### Severities

| Severity | Meaning |
|---|---|
| **Critical** | Lost in the upgrade: object, program or binding missing. |
| **High** | Configuration value, program code or binding source differs, or a value is now forced. |
| **Medium** | Stored setpoint/value, description or object type differs. |
| **Low** | Minor, pre-existing, or runtime state. |
| **Info** | Expected change (new property in the new version, hardware identity, timestamps). |

The overall verdict is **PASS** (nothing differs), **REVIEW** (nothing lost, but differences need an engineer's review) or **FAIL** (something was lost).

Objects in the `System` folder legitimately change between versions, so their severities are lowered one level (you can also exclude them). Objects on *other* servers cannot be checked from a single-server backup and are labelled as external.

## Use it

### Hosted

Open the hosted page, pick the *before* and *after* backups, click **Validate upgrade**, then **Download Excel report**.

### Offline / on your own PC

ES modules and WebAssembly don't run from `file://`, so serve the folder locally with any static web server:

```powershell
node tools/serve.mjs
```

Then open <http://localhost:8080>. (`python -m http.server 8080` works too.)

### Command line

```powershell
npm install
node tools/cli.mjs before.xbk after.xbk report.xlsx
```

Options: `--no-system`, `--no-variables`, `--issues-only`. The exit code is `1` when the verdict is FAIL, so the CLI can be used in scripts.

## Host it yourself

The site is static files only: `index.html`, `assets/`, `src/`, `vendor/`. There's no build step.

**GitHub Pages:** push the repository to GitHub, then go to *Settings → Pages → Build and deployment → Deploy from a branch* and choose `main` / root. The site is published at `https://<user>.github.io/<repo>/`.

Any other static host (Netlify, Cloudflare Pages, IIS, nginx, an intranet share behind a web server) works the same way. Serve `.wasm` as `application/wasm`.

## Development

```powershell
npm install        # dev copies of sql.js, JSZip, ExcelJS
npm run vendor     # refresh vendor/ from node_modules
npm test           # engine tests on synthetic backups
```

| Path | Purpose |
|---|---|
| `src/xbk.js` | Opens `.xbk` archives (ZIP) and the embedded SQLite configuration database |
| `src/model.js` | Builds the object tree, effective property values, bindings and program content |
| `src/compare.js` | Matching and comparison rules, severities, verdict |
| `src/report.js` | Excel workbook |
| `src/app.js` | Browser UI |
| `tools/cli.mjs` | Command line |
| `test/` | Tests. Fixtures are generated in code, so **no real backups are committed** |

**Never commit real backups.** They contain site names, user accounts and encrypted credentials. `.gitignore` excludes `*.xbk`, `*.db` and `*.xlsx`.

## How it works

An `.xbk` backup is a ZIP archive. `Configuration/configuration.db` inside it is a SQLite database containing the object tree (`ObjectInstance`), configured values (`PropertyInstance`, `ConfiguredVariableValue`, `ForcedVariables`), type definitions with defaults (`ObjectType`, `Property`) and bindings (`BindingEntry`). Program and graphic content lives under `UDT/`. During the upgrade, private program types (`private.C…`) are re-hosted as shared UDTs (`udt.….…`). The validator recognises this as an expected migration and compares the content instead of the type name.

## Limitations

- Compares what is stored in the backups. It does not read live values from the controller, so runtime values naturally differ between backups taken at different times.
- Checked against SmartStruxure 1.9 and EBO 7.1 backups of an AS-P. Other versions and server types use the same database layout but may report version-specific properties as added or removed.
- Trend/event history databases are not compared.

## Disclaimer

Independent engineering tool. Not affiliated with or endorsed by Schneider Electric. SmartStruxure, EcoStruxure and Building Operation are trademarks of their respective owner. Always confirm results on the live system before signing off an upgrade.

## License

MIT. See [LICENSE](LICENSE). Bundled libraries in `vendor/` keep their own licenses (sql.js, JSZip and ExcelJS, all MIT).
