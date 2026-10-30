# Print TOC section-list shots (9999997)

Real Chrome `--print-to-pdf` for every template. Before = main `12b7cd0` libs;
after = this branch (shared TOC section list for print parents).

Each case: `*-full.pdf` (Chrome print), `*-print.html`, `*-toc-nums.json`,
`*-print-nums.json`, `*-sec1-chain.json`.

## Summary

| Case | Before TOC⊆print | After TOC⊆print | Before §1 has Warranty parent | After §1 has Warranty parent |
|------|------------------|-----------------|-------------------------------|------------------------------|
| `wet` | YES | YES | 1.5 | 1.5 |
| `fb` | YES | YES | 1.5 | 1.5 |
| `ps` | YES | YES | 1.5 | 1.5 |
| `trt` | YES | YES | n/a | n/a |
| `trt-ro` | YES | YES | 1.5 | 1.5 |
| `cp` | YES | YES | n/a | n/a |
| `pcn` | YES | YES | 1.5 | 1.5 |
| `wsp` | YES | YES | 1.5 | 1.5 |
| `mismatch-trt-ftx` | NO (48 missing) | YES | MISSING (kids 1.5.1,1.5.2) | 1.5 |

## Must1 (mismatch-trt-ftx)

FTX fixed under TRT `plh-goby` + hide stock 1.5/1.6. On main, print body is
`1.4 → 1.5.1 → 1.5.2` (no Warranty parent) while TOC still lists wet-outline
ghosts. After: TOC and print both densify to `1.4 → 1.5 → 1.5.1 → 1.5.2`.

PDFs: `before/mismatch-trt-ftx-9999997-full.pdf`, `after/mismatch-trt-ftx-9999997-full.pdf`.

## Also from main (#155 densified numbers)

Surface cross-checks: `fb-9999997-surfaces.html`, `trt-9999997-surfaces.html`.
Real Chrome shots for gray-bar 1.7→1.5: see `shots/real/MANIFEST.md`.
