# Empty-lines evidence (Lev2 #172)

Head (full): `45b6bb0604cb23023bee0b3b590ed04a53d16512`
Head (short): `45b6bb0`
Zone: America/Chicago. Local DB only. 9999997 via POST /api/drafts/open-new.

## What this head does
- Cell serialize/parse keeps consecutive empty lines (GrowingCell Enter).
- Print: `formatRichText({ keepBlankRuns: true })` only on table-cell paths in om-preview-media.
- First empty = existing 4px om-blank; each additional = 1.2em om-blank-line (Designer).
- Body + safety callouts stay on main collapse (one 4px spacer per blank run).
- Text-PDF backup (om-pdf-write): om-blank → 4pt gap; om-blank-line → full LINE gap.

## Fix side
- Doc: `MCI–FB-9999997–EMPTYLINES20261104155349–FIX–OMM–REV0`
- Cell after reload: `"Line one\n\n\nLine two"`
- Body after reload lineCount: 4
- Print info: `{"blanks":4,"blankPara":2,"blankLine":1,"bytes":147183}`

## Shots (editor vs print side by side)
- `fix/side-by-side-cell.png` — editor cell vs print cell
- `fix/side-by-side-body.png` — editor body vs print body
- Also: 01–06 sequence, 05-print.pdf/html, editor-*-crop.png, print-*-crop.png

## Count note
- Prior evidence "4 om-blank" = cell 2 + body probe 2 (SG: both had two empties; old head emitted 4px each). Count was fine.
- At this head: blankPara=2 (cell first empty + body collapsed run), blankLine=1 (cell second empty at 1.2em). The raw `/om-blank/g` hit count is 4 because `om-blank-line` also matches the `om-blank` substring once.

## Body opt-in (if VERT says yes)
- One line: pass `{ keepBlankRuns: true }` from `bodyPara` in `src/lib/om-document-html.ts` (and optionally om-safety).
