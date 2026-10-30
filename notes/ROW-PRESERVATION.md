# Freeze row-preservation (31 PRINT_CASES) — section-number single-source

Result: **PASS** — **31/31 against the original, unmodified baseline** (main `9d9ef8e`).

Diff vs main touches only UI numbering (`OmBuilderCanvas.tsx` + new `om-subgroup-label.ts` + tests). No change to `om-document-html`, `om-pdf-export`, `builder-print-frozen.ts`, or presets. `vitest run src/__tests__/builder-print-freeze.test.ts` → 31 passed.

Unchanged body identity: printType, header, footRule, majors, mntPrune, printAlerts, packErrors (implicit — freeze hashes match FROZEN).
