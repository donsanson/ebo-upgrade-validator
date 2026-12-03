# Design system

Product UI for engineers at work: scanability and trust come before expression. The brand lives in precise details.

## Brand

- **Logo:** `assets/brand/wizard-logo.png` on white only (the mark's inner shapes are transparent). Favicon and app icon are cropped from the mark.
- **Colour:** green `#169E49` and white.
  - `--brand-500 #169E49`: the logo, the tool band behind each tool's title, accents, focus rings, selected tabs. Only large type (≥ 24 px) sits directly on it.
  - `--brand-700 #0E7F39`: primary buttons, links and small green text on white (5.1:1 contrast).
  - Tints `--brand-50/100/200` for hover, selection and the "after" column.

## Tokens

All values are in `assets/css/tokens.css`: colours, type scale (fixed rem, ratio ~1.2), 4 px spacing grid, radii, shadows, durations. Do not hard-code values in tool stylesheets.

## Type

One family: the platform UI font (Segoe UI on Windows). Monospace (Cascadia Mono / Consolas) only for paths, values and code. Numerals are tabular everywhere.

## States

Every interactive component has default, hover, focus-visible, active, disabled and busy states. Status colours carry meaning only:

| Meaning | Token pair |
|---|---|
| OK / identical | `--ok-fg` / `--ok-bg` |
| NOK / lost / different | `--nok-fg` / `--nok-bg` |
| Site test / review | `--site-fg` / `--site-bg` |
| N/A | `--na-fg` / `--na-bg` |
| Before upgrade column | `--before-fg` / `--before-bg` (slate) |
| After upgrade column | `--after-fg` / `--after-bg` (green tint) |

## Signature: the sign-off sheet

The Upgrade Validator shows the Database Validation Check List as the sign-off form itself: grouped rows, a stamped status (OK / NOK / Site test / N/A) and the evidence behind each stamp, one click away. New tools that end in a sign-off should reuse `.stamp` and this row pattern.

## Motion

150–250 ms ease-out, for state changes only (hover, drawer opening, expand). `prefers-reduced-motion` turns motion off.
