# Alert-in-cell shots (Lev2) — PR #158

Local 9999997 Filter Fans cell with an inline WARNING. Bare look: **hanging icon + one text block (bold signal word + body inline)** so wrapped lines align under WARNING: (VERT ref / Designer Must @46772d5).

| File | Surface | Engine | Template |
| --- | --- | --- | --- |
| `ref-vert-warning.png` | VERT reference (Filter Fans WARNING) | — | — |
| `wrap-fb.png` | **Re-gate Must:** Chrome print crop — body wraps 2+ lines, line 2 under WARNING: | **Real Chrome** CDP of print HTML (`--remote-debugging-pipe`; layout matches print CSS) | FB |
| `wrap-trt.png` | Same wrap crop | **Real Chrome** CDP | TRT |
| `fb-editor-cell.png` / `.html` | Builder editor cell (Insert safety alert → WARNING, Remove) | **Real Chrome** CDP | FB |
| `trt-editor-cell.png` / `.html` | Builder editor cell | **Real Chrome** CDP | TRT |
| `fb-print-html.png` / `.html` / `fb-print-chrome.pdf` | Print HTML → Chrome print-to-PDF → `pdftoppm` | **Real Chrome** `--headless=old --print-to-pdf` (no user-data-dir) | FB |
| `trt-print-html.png` / `.html` / `trt-print-chrome.pdf` | Print HTML → Chrome print-to-PDF → `pdftoppm` | **Real Chrome** `--headless=old --print-to-pdf` | TRT |
| `fb-print-html-cdp.png` / `trt-print-html-cdp.png` | Optional cell crop of print HTML via CDP | **Real Chrome** CDP | FB/TRT |
| `fb-text-pdf.png` / `.pdf` | Generate PDF text-PDF fallback (`writeOmPdfBytes`) | pdf-lib + `pdftoppm` (not Chrome; FYI only) | FB |
| `trt-text-pdf.png` / `.pdf` | Generate PDF text-PDF | pdf-lib + `pdftoppm` | TRT |

## Notes
- Wrap fix (Designer HOLD @46772d5): bare branch is icon column + `.om-safety-text` holding `<strong class="om-safety-label">WARNING:</strong>` and `<span class="om-safety-msg">…</span>` inline — not 3-col icon|label|msg. Section alerts unchanged.
- `wrap-*.png` measured line2.left === label.left (hangs off icon only). Script: `scripts/render-alert-in-cell-shots.mts`.
- All PNGs verified non-blank (color count ≫ 8).
