# Changelog

All notable changes. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [2.0.0] - 2026-12-03

### Added

- Database Validation Check List: all 18 sign-off criteria evaluated automatically (OK / NOK / Site test / N/A) with remarks and evidence, plus additional checks (graphics, BACnet, entered setpoints, engineering added after the upgrade).
- Per-point roll-up: for every IO point, value object and BACnet/Modbus point, its settings, value, forcing, the bindings into it and the bindings that read from it.
- Excel report: "Database Validation" sheet in the sign-off layout, "Checklist Evidence" and "Points" sheets.
- Object details now list every property and binding of the object.
- b3 controller script programs are compared line by line.
- Multi-tool shell (`src/shell/`) with a tool registry, so more tools can be added.
- ESLint, Prettier, CI (lint, format, tests), Dependabot, contribution and security guides.

### Changed

- New interface in the brand colours (green #169E49 and white) with the wizard logo.
- Values written by a binding are reported as live values (Info), not as differences.
- Properties that were empty before the upgrade and are filled in by the new version are reported as Info.
- Repository layout: `src/core/`, `src/shell/`, `src/tools/upgrade-validator/`, `scripts/` (was `tools/`).

## [1.0.0] - 2026-12-02

### Added

- First release: compare two `.xbk` backups (objects, properties, bindings, programs, graphics, IO points) in the browser and export an Excel report.
