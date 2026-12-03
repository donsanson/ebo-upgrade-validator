# Contributing

## Set up

```powershell
npm install
npm start          # http://localhost:8080
```

## Before every pull request

```powershell
npm run check      # ESLint + Prettier check + tests, the same as CI
```

- Keep changes small and focused; one tool or one concern per pull request.
- Add or update tests in `test/`. Generate test data in code (see `test/fixture.mjs`).
- Update `README.md`, `docs/` and `CHANGELOG.md` when behaviour changes.
- Follow [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): tools import from `src/core/`, never from each other.
- UI changes follow [docs/DESIGN.md](docs/DESIGN.md) and use the tokens in `assets/css/tokens.css`.

## Never commit

Real backups (`.xbk`), extracted databases (`.db`), generated reports (`.xlsx`) or anything from a customer site. They contain site names, user accounts and encrypted credentials. Put local test files in `.local-test/` (ignored by git).

## Commit messages

Short imperative subject (`Add Modbus register check`), a blank line, then what and why.
