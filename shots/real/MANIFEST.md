# Real Chrome evidence — #155 single-source section numbers

- **before** = stock outline (Receiving 1.5 + Temporary Storage 1.6 + Warranty 1.7)
- **after** = hide(1.5,1.6) + add custom "Shot probe" + delete that custom (densify Warranty → **1.5**)
- Books: local Cortex-shaped FloBoy `MCI-FB-9999997-OMM-REV0` and TRT-ro `MCI-TRT-9999997-OMM-REV0` (`wetTemplateId: ro-template`)
- Canvas: real `OmBuilderCanvas` in headless Chrome (same CDP harness as `om-nav-docked-chrome.test.ts`), not synthetic HTML bars
- Print: `buildOmDocumentHtml` + `buildPrintCss` → Chrome `--print-to-pdf`; TOC + §1 body PNGs are `pdftoppm` rasters of those PDF pages
- Script: `scripts/render-real-section-number-shots.mts`
- Range label **`2.1 – 2.6 Installation`** is already on `origin/main` (`src/lib/om-template.ts:209`) — not introduced by #155

## Gray bars (key proof)

| side | FB / TRT-ro gray bar texts (1.4–2.x) |
|------|--------------------------------------|
| before | `1.4 System Overview` · `1.5 Receiving…` · `1.6 Temporary Storage` · `1.7 Warranty…` · `2.1 – 2.6 Installation` |
| after | `1.4 System Overview` · **`1.5 Warranty and Limitations`** · `2.1 – 2.6 Installation` (Receiving/Temporary gone; template key `1.7` densified to display `1.5`) |

## Print §1 chain (after)

FB and TRT-ro both: `1 → … → 1.4 → 1.5 → 1.5.1 → 1.5.2` (Warranty **parent present**).

## Files per book per side (`shots/real/{before,after}/`)

- `{fb\|trt-ro}-9999997-gray-bars.png` + `.json` — OmBuilderCanvas subgroup headers
- `{fb\|trt-ro}-9999997-builder-with-nav.png` — builder chrome
- `{fb\|trt-ro}-9999997-nav-machine.json` — densified nav targets (same path as TOC)
- `{fb\|trt-ro}-9999997-toc.png` / `-body-sec1.png` / `-full.pdf` / `-print.html` / `-print-sec1-chain.json`

## Must 1 / Cheaky

Matching-template TRT-ro print on main `12b7cd0` and this PR both emit parent `1.5`. No print change in #155. See `notes/MUST1-TRT-PRINT.md`.
