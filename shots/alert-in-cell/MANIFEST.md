# Alert-in-cell shots (Lev2) — PR #158

Local 9999997 Filter Fans cell with an inline WARNING. Bare look: **hanging icon + bold signal word + body** (VERT ref).

| File | Surface | Engine | Template |
| --- | --- | --- | --- |
| `ref-vert-warning.png` | VERT reference (Filter Fans WARNING) | — | — |
| `fb-editor-cell.png` / `.html` | Builder editor cell (Insert safety alert → WARNING, Remove) | **Real Chrome** CDP `--remote-debugging-pipe` + `--headless=new` (same as #157 / `om-nav-docked-chrome`) | FB |
| `trt-editor-cell.png` / `.html` | Builder editor cell | **Real Chrome** CDP (same harness) | TRT |
| `fb-print-html.png` / `.html` / `fb-print-chrome.pdf` | Print HTML → Chrome print-to-PDF → `pdftoppm` | **Real Chrome** `--headless=old --print-to-pdf` (same as #156/#157 print shots; no user-data-dir) | FB |
| `trt-print-html.png` / `.html` / `trt-print-chrome.pdf` | Print HTML → Chrome print-to-PDF → `pdftoppm` | **Real Chrome** `--headless=old --print-to-pdf` | TRT |
| `fb-print-html-cdp.png` | Optional cell crop of print HTML via CDP | **Real Chrome** CDP | FB |
| `trt-print-html-cdp.png` | Optional cell crop of print HTML via CDP | **Real Chrome** CDP | TRT |
| `fb-text-pdf.png` / `.pdf` | Generate PDF text-PDF fallback (`writeOmPdfBytes`) — icon + WARNING: + message | pdf-lib + `pdftoppm` (not Chrome) | FB |
| `trt-text-pdf.png` / `.pdf` | Generate PDF text-PDF | pdf-lib + `pdftoppm` | TRT |

## Notes
- Re-shot 2026-10-30 CT with working box Chrome patterns from #156/#157 (Designer rejects non-Chrome, see #155).
- Editor: esbuild-bundled `OmCellSafetyAlert` in Filter Fans table (local 9999997 book content); brand blues FB `#00468B` / TRT `#1F58A5`.
- Print: `buildPrintCss` + `renderSectionTableHtml` → file URL → Chrome `--headless=old --no-sandbox --disable-gpu --print-to-pdf --print-to-pdf-no-header` (no `--user-data-dir`; that combo hangs on this box).
- Text-PDF kept from prior `writeOmPdfBytes` run; PDF embeds `/Subtype /Image` for the alert icon.
- All PNGs verified non-blank (color count ≫ 8). Script: `scripts/render-alert-in-cell-shots.mts`. Shots live in this directory.

## Bare mode
Default: hanging flex (`om-safety-alert--bare`) — icon | `WARNING:` | message. Easy to switch to 3-col borderless in `alertBoxHtml` bare branch.
