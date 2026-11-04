# render-probe fixture (branch `lev2-render-probe` only)

- `print-book.html` — ~25 CSS letter pages, synthetic **MCI-FB-9999997-OMM-REV0** branded-shaped book.
  TeX Gyre Adventor (GUST) embedded as base64 `@font-face` for **size/memory measurement only**.
  Not wired into product CSS / print path / #176.
- `fonts/` — source OTFs + GUST note (also embedded in the HTML).
- No DB, Blob, or prod data.

Local baseline: `node scripts/render-probe-local.mjs`
