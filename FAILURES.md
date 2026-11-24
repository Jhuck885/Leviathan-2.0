# Rule suite: known failures on main

Found on 2a3e58b; rechecked on 08de0f1 (after #233).

Found by `npm run test:rules` (`src/__tests__/rules`, rule table in `src/__tests__/rules/RULES.md`). Each entry is in `src/__tests__/rules/known-failures.ts`; a fix deletes its entry, and the test then has to pass. All repros use the 9999997 fixtures only.

| Id | Rule | Cases | Owner |
| --- | --- | --- | --- |
| F1 | R1 chosen logo on every header | all 31 | fixed on main by #233; R1-chosen passes and its entry is removed |
| F2 | R4 one numbering source (body = TOC = nav) | PS blank, PS MNT, custom books | fixed in the stacked fix PR (branch lev2-rule-fixes) |
| F3 | R5 delete leaves no gaps; R4/R15 for the same state | RO Template book, WET master with RO body | open: needs a product call first (see below) |
| F4 | R6 opening never changes the book | WSP for PS and TRT (4 cases) | fixed in the stacked fix PR |
| F5 | R8 revision table caps, one line, exact words | all 31 | fixed in the stacked fix PR (print change, revision page only) |
| F6 | R9 ≥ ≤ Ω in the text PDF | all 31 | fixed in the stacked fix PR |
| F7 | R15 late level-1 print drop | RO Template book | print-drop PR, branch lev2-print-drop-fix (not fixed here) |

## F1 Header ignores the logo chosen for the book (fixed by #233)

- Status: fixed on main 08de0f1. `pageHeaderHtml` now takes the cover and uses `headerLogoSrc(cover, brand)` (`src/lib/om-cover-logo.ts`), the cover's own choice; with no upload the brand mark prints (WET its header cut). R1-chosen passes on all 31 cases.

- Repro: any book; set `cover.logoDataUrl` (Cover panel, upload a logo). The cover prints it; every page header still prints the brand logo.
- Root cause: `src/lib/om-front-matter.ts:266-273` `pageHeaderHtml` picks `brandHeaderLogoDataUrl(brand)` from the project type; the cover uses `coverLogoSrc(cover, brand)` at `om-front-matter.ts:316`. Two sources.
- Plan: owned by the one-logo PR. Its test flips `R1-chosen` (delete the entry). Note for that PR: `R1-default` treats WET's `WET_Primary_Logo_2026_header.png` as the same logo as `WET_Primary_Logo_2026.png` on the cover; if the one-logo rule means the identical file, that PR should tighten `logoId` in `rule-suite-print.test.ts`.

## F2 PS books print a 1.7 heading the TOC and nav never list (fixed)

- Fix: the PS-only branch in `om-document-html.ts` (`isPs && n === 1 && !wsp`) is deleted; the 1.7 parent prints through the generic parent-heading emit like every other parent, so it prints only when the outline lists it. Freeze: ps-blank and ps-mnt changed (the stray heading only); deleting the branch itself changed no hash (all 30 cases, every field, byte-identical to the guarded version at 2dfab6a).

- Repro: a PS blank book (or a PS MNT book, or a blank book filled with added sections). The body prints "Section 1.7 Warranty and Limitations" with the parent text; the TOC, nav and header bar have no 1.7.
- Root cause: `src/lib/om-document-html.ts:1009-1025`, a PS-only branch (`isPs && n === 1 && !wsp`) emits the 1.7 parent whenever field `s1_7_1` or `s1_7_2` has text or media, even when the book's outline (`tpl.fixed`) has no 1.7 rows (blank and MNT outlines). The stock fields still carry that text. The TOC comes from the outline (`buildEffectiveToc`, `om-section-overrides.ts:217`), so the two disagree.
- Plan (one path): emit the 1.7 parent only when the outline has a 1.7 child row, the same test the TOC uses, and drop the PS-only branch in favour of the generic parent-heading emit every other parent uses. Print change: PS blank and PS MNT books lose the stray 1.7 heading; freeze cases `ps-blank` and `ps-mnt` re-baseline (needs VERT's scoped yes). go-by, housing and WTP are unchanged.

## F3 Delete on 1.0 keeps its added sections under an unlisted "Section 1"

- Repro: RO Template book; Delete on 1.0 (major bar). Purpose, Disclaimer and the 7 safety sections stay, renumbered 1.1 to 1.2.7. The TOC lists 1.1 to 1.2.7 with no 1.0; the body prints them under an untitled "Section 1" that the TOC never lists. The numbers have a gap at the top level (TOC starts at 1.1).
- Root cause: `src/lib/om-builder-edits.ts:53-62` `hideSectionsEdit` and `src/lib/om-hide-sections.ts:5-13` `idsForMajor` hide only template ids; added sections stay in the bucket. `src/lib/om-major-headings.ts:139-151` then gives the bucket an untitled step ("Section n") that `buildEffectiveToc` does not list.
- Plan: needs one product call before code. Rule 5 says deleted sections are gone everywhere; the open delete-warning PR (#230) currently tells the user the added sections stay. Option A (matches rule 5 and Designer's planned delete-hides-customs follow-up): Delete on a major also hides its added sections, through `idsForMajor`, so nav, TOC, body and numbering lose them together and Restore brings them back. Option B: keep them and make the TOC list the untitled heading. A is recommended. Not built until Cheaky confirms with VERT, because it changes what Delete does and #230's wording.

## F4 Opening a Written Spec book adds another attachment index each time (fixed)

- Fix: `initialOmMedia` (`om-defaults.ts`) skips outline-gap keys when the book has stored media, so only a new book seeds the gap index (onto Hardware), and moves gap-key indexes onto the owner only for a new book (`remapSeedIndexesOffGaps`). `stripWetIndexesFromPs` writes a pack key only when it removes a WET index, so opening a PS book no longer adds empty s6 to s11 entries (a PS WSP book gained an empty s7 entry on its first open). Opening a stored WSP book leaves its stored media byte for byte, including an older book that still stores the gap index under s7 (print reads it onto Hardware). Freeze unchanged. Tests: three reopens of a stored WSP map leave it identical (`om-outline-gap-media.test.ts`); R6 checks the first open on every book and the s7 layout on the 4 WSP books (`R6-gap-index`).

- Repro: a WSP book (PS or TRT) saved without `noStockAttachIndex` (books from before that flag). Open it: Hardware (s8) gains another stock attachment index table. Every open adds one more (2, 3, 4, 5 tables after 3 opens); the next edit saves them.
- Root cause: `src/lib/om-defaults.ts:405-429` `initialOmMedia` runs on every open (`om-builder-model.ts:501-511`). It seeds the stock index for gap key s7 because s7 has no index, then `remapSeedIndexesOffGaps` (`om-outline-gap-media.ts:142`) moves it onto s8, so s7 is empty again at the next open.
- Plan (one path, no print change for new books): check the densified owner, not the gap key, before seeding (skip when the owner already holds that index), and seed stock indexes only for a book with no stored media. Freeze is unchanged (new books). Opened old WSP books stop growing; already-duplicated tables are left as stored (no rewrite on open).

## F5 Revision page tables are not ALL CAPS, wrap, and use other words (fixed)

- Fix: `renderRevisionPageHtml` prints both tables through `revisionPageTable(table, 'history' | 'legend')`: headers and cells in capitals (marks and link targets kept). Two stock cells print the settled words, nothing else is reworded: a Revision History header still holding a stock column's old words (`Amendment / Description Of Change`, `Amendment / Description`) prints DESCRIPTION OF CHANGE (the column's print label is now `Description of Change`, `om-front-matter.ts`), and the legend's IFA definition cell holding exactly the old stock `ISSUE FOR APPROVAL` prints ISSUED FOR APPROVAL. Typed cells only go to capitals. Cells and headers print `white-space:nowrap` (`renderPageTableHtml(..., { oneLine: true })`), and the print CSS keeps `.om-revision` tables nowrap with auto column widths (it forced `white-space:normal` on every data table with `!important`). R8 checks the exact headers ISSUE / REVISION / DATE / REVISED SECTIONS / DESCRIPTION OF CHANGE, that the backup (text) PDF draws them on one line, and (test:chrome) that Chrome prints them on one line.
- Open for Designer (measured, not decided): with no wrapping, a long description does not fit. In the Chrome print harness a 246-character description prints only its first 74 characters (to "PUMP DATA SHEETS,") and the DESCRIPTION OF CHANGE header is pushed off the page; the rest is cut at the page edge. Main wrapped it over 6 lines. The backup PDF wraps it over 5 lines inside the margin. Shots and numbers: `shots-236/INDEX.md` (S2).

- Repro: any book. Headers print "Issue", "Revision", "Date", "Revised Sections", "Amendment / Description Of Change"; the first row says "Initial draft for review"; the legend says "Revision Type", "Definition" and "ISSUE FOR APPROVAL"; cells are `white-space:normal`.
- Root cause: `src/lib/om-front-matter.ts:82-88` (column print labels), `:207` (default description), `:212-215` (legend words), `:228-231` (legend headers); cells come from the shared renderer `src/lib/om-preview-media.ts:259` with `white-space:normal`. `renderRevisionPageHtml` (`om-front-matter.ts:673-700`) passes both tables through unchanged.
- Plan (one path, render time only, no stored-data rewrite): in `renderRevisionPageHtml`, pass the Revision History and Issue Legend tables through one "revision page" view that upper-cases header and cell text (keeping marks like bold), sets the change column header to DESCRIPTION OF CHANGE and the legend to ISSUED FOR REVIEW / ISSUED FOR APPROVAL, and renders their cells with `white-space:nowrap`. The editor shows the same view. Print change on every book (revision page only): all 29 freeze cases re-baseline. VERT approved this legend print change on 2026-11-18 (10:26 PM CT); the merge still needs his typed yes. Open design point for Designer: a long description at `nowrap` needs a rule (shrink the column font or let the table grow); without one it can overflow the page.

## F6 ≥ ≤ Ω print blank in the text PDF (fixed)

- Fix: U+2265, U+2264, U+03A9 added to `SYMBOL_FONT_CHARS` and its regexes in `om-pdf-write.ts`. Freeze unchanged; one synthetic text-PDF hash (`punct`, which contains ≤ Ω) re-baselined.

- Repro: type "≥ ≤ Ω" in any section; Generate PDF with pop-ups blocked (the text PDF). Those three print as blanks; Δ Ø ° ± µ print.
- Root cause: `src/lib/om-pdf-write.ts:19` `SYMBOL_FONT_CHARS` lists the characters drawn with the bundled DejaVu Sans; ≥ ≤ Ω are not in it and WinAnsi cannot encode them, so the writer drops them.
- Plan: add U+2265, U+2264 and U+03A9 to `SYMBOL_FONT_CHARS` (DejaVu Sans has all three). Chrome print is already right. Print change only for books containing those characters; no freeze case contains them, so the freeze stays byte-identical. VERT approved it 2026-11-18 ("To all. Fix"); the merge needs his typed yes.

## F7 Late level-1 section drops earlier added sections from print

- Repro: RO Template book; Delete on 1.0; an added section at 1.6 set to level 1. The 9 added sections before it stay in the TOC and on screen but vanish from the printed body.
- Root cause: `src/lib/om-major-headings.ts:139-151` (untitled step only for buckets with no level 1) with `om-document-html.ts:1079-1090` printing customs only under each level-1 step.
- Plan: owned by the print-drop PR (branch lev2-print-drop-fix). Its fix flips `R15-late-l1` (delete the entry).

## Not failures, for the record

- R10: the rule list says "13 pt"; VERT's dated words (2026-11-02) are "Make print and PDF 13 so they match the builder screen". Builder and print are 13px; the backup text PDF is 12 pt, tracking 13px. The suite checks 13 in the builder's unit. If he means 13 point, every page reflows; that needs his call.
- R9: the header document number is inline Courier New in the HTML, but the print CSS forces Century Gothic on it (`om-pdf-export.ts:112-114`), so print is Century Gothic.
