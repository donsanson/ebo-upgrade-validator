# Security

## Design

- All processing happens in the browser tab. Backups are never uploaded or stored.
- Content-Security-Policy: `default-src 'self'`; no inline scripts or styles; no outgoing connections to other origins.
- Third-party libraries (sql.js, JSZip, ExcelJS) are vendored in `vendor/` and served from the same origin.
- Dynamic markup is escaped by default (`src/core/dom.js`).

## Reporting a vulnerability

Please report security issues privately to the repository owner through GitHub's **Security → Report a vulnerability** (private vulnerability reporting), not in a public issue. Include steps to reproduce. You will get a reply within five working days.

## Data handling for contributors

Never attach real backups, database files or reports to issues or pull requests.
