# PR #149 remaining brief items (America/Chicago)

Queried / verified 2026-10-29 ~20:40 CT on `lev2-cover-editable` (post-merge d0d4b7f).

## 1. Change Number in-place (same REV) + message

- Owner **Correct this draft** on a Current book posts `/api/drafts/number-edit` (not rename).
- E2E: `src/__tests__/admin-number-edit.test.ts` — `FB-CTX-OMM-REV0.1` → `FLOBOY-CORTEX-OMM-REV0.1` same REV.
- DB e2e (skipped without `ADMIN_NUMBER_EDIT_TEST_PG_URL`): `admin-number-edit-db.test.ts` same pair.
- Context-bar param note is **`Saved client, description, and project number.`** — the old
  `Saved. The document number did not change.` string is gone (`rg` zero hits in `src/`).

## 2. Verbatim number + parity

- Cover + header both use `printedDocNumber(ctx.documentNumber)` (`om-front-matter.ts`).
- `coverProjectNumberLine` / `coverExtraLineHtml` deleted from production code.
- Proof tests: `cover-composers-gone.test.ts`, `cover-header-number-parity.test.ts`,
  `fb-ctx-legacy-rename.test.ts`, `floboy-cortex-number.test.ts`.
- `rg coverProjectNumberLine src/` → only test strings asserting absence.

## 3. REV0 in freeze / shots

- Fixture document numbers already end in `-REV0` / `-REV0.1`. Old cover composer stripped the
  REV segment, so covers printed `…-OMM` while headers kept `…-OMM-REV0`. After the verbatim
  change, cover = header, so freeze PNGs / Designer shots show **REV0** on the cover number line.
  That is intentional, not a new revision.

## 4. Freeze 30 vs 31 + no body drift

- `PRINT_CASES` keys = **30**; `FROZEN` keys = **30** (includes `pcn` + `pcn-template`).
- `rg -c 'builder:' src/__tests__/fixtures/builder-print-cases.ts` = **31** (string occurrences,
  including type/field text — not a 31st fixture).
- `freeze-ps-go-by-diff.txt`: body identity UNCHANGED for `printType`, `header`, `footRule`,
  `majors`. CHANGED only cover-affected: `html`, `css`, `printDom`, `layoutDom`, `layoutCss`,
  `textPdf`.

## 5. Prod read-only counts by division

Project `emruxvcrimmmkpogvynp` via `user-Supabase--leviathan` (SELECT only).

Scoped drafts (exclude `WET-RO-MASTER%` and `UNNUMBERED%`):

| division | drafts | cover would gain REV (old composer stripped it) | numberLineAbove/Below set |
|---|---:|---:|---:|
| ALL | 37 | 36 | 4 |
| CP | 3 | 3 | 0 |
| ENG | 1 | 0 | 0 |
| FB | 4 | 4 | 0 |
| PS | 17 | 17 | 0 |
| TRT | 12 | 12 | 4 |

numberLine rows (lengths only; content not listed): four `MCI–TRT-9999997…` test books + one
`UNNUMBERED-…` WET master display name (11/11). Print path for those fields is **dropped**;
JSON fields left for copy-reset.

## 6. numberLine print path + cover line removal

- UI Line(s) above/below removed earlier; `coverExtraLineHtml` gone.
- `cover-numberline-print-dropped.test.ts` + cover HTML asserts `SHOULD-NOT-PRINT*` absent.
- Stored `cover.numberLineAbove/Below` untouched.

## 7. GapSteppers / spacing

- Three GapSteppers + `SHOW_COVER_GAP_STEPPERS` deleted (VERT 12:57 CT).
- `gapBefore*` JSON left, ignored on print (`COVER_SPACING` rev1.1 tokens).
- `OmCoverPanel` has no stepper controls (`rg GapStepper src/` → comment only).


## Gates (branch vs d0d4b7f)

- `tsc --noEmit`: clean
- `eslint .`: 0 errors / 6 warnings (unused vars in tests)
- `next build`: clean
- `vitest run`: 16 failed / 2615 passed — **same 16 failures on d0d4b7f** (toolbar + Chrome ETIMEDOUT under box load); counted pre-existing
- `COVER_ONE_PAGE_CHROME=1` cover-one-page: pass (3/3) after headless=old dump-dom

## Chrome print shots (local 9999997)

OUT=`/workspace/lev2-cover-hardcoded/shots` at 2026-10-29 20:18 CT. Matrix FB/PS/WET/CP × typical/blank/worst all pages=1; plus pages1-3 p1/p2/p3 per division.
