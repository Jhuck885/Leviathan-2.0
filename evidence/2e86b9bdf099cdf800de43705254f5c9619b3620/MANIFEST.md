# PR3 evidence — one-file inline publish

- **Branch:** `lev2-inline-publish`
- **Base:** `main` @ `98a0ca926a44141fc75f4b9b63aa6b112b72ae89`
- **Evidence dir:** `evidence/2e86b9bdf099cdf800de43705254f5c9619b3620/`
- **Commit:** `ba43658523e66e9fced13936f215c9c8ae27ef08`
- **When:** 2026-11-04 ~1:35 PM CT (America/Chicago)
- **Book:** local open-new FloBoy OMM only (`9999997…` project numbers). Never Cortex / FB-CTX / protected books.
- **Server:** `http://127.0.0.1:3591` (local Next only)

## Checks

| Check | Result |
| --- | --- |
| One published PDF download | PASS — `MCI–FB-99999972IJHAP1–E2EP32IJHAP–PR3INLINE–OMM–REV0.1.pdf` (20 pages, ~103 KB) |
| Filename is not `SECTION-PACKS` | PASS |
| Publish alert has no SECTION-PACKS / two-file / “not inside” copy | PASS — see `02-publish-alert.txt` |
| Attachments spliced after sections (pdfs[] order) | PASS — VFD cutsheet pp.17–18, brochure p.19, datasheet p.20 |
| Index page cells stamped with real start pages | PASS — CUTSHEET-A **17**, BROCHURE-B **19**, DATASHEET **20** |
| Landscape pack page preserved | PASS — datasheet page 20 is landscape (792×612) |
| Fail-loud on missing attachment | PASS — alert + no download; see `04-fail-loud-alert.txt` |
| Freeze (no-attachment path) | PASS — 31/31 builder-print-freeze |
| Focused tests | PASS — om-pdf-publish (10) + builder-print-attach-publish (5) |

## Shots

| File | What |
| --- | --- |
| `shot-toc.png` | TOC (published page 3) |
| `shot-index.png` | Attachment Index with stamped pages 17 / 19 / 20 (published page 16) |
| `shot-attach-first.png` | First attached page (VFD cutsheet p1) with continued flow |
| `shot-attach-last-landscape.png` | Last attached page (pump datasheet, landscape) |
| `shot-fail-loud.png` | Builder after fail-loud Generate (missing cutsheet) |
| `02-publish-alert.txt` | Full publish success alert (one-file wording) |
| `04-fail-loud-alert.txt` | Fail-loud alert text |
| `03-published.txt` | pdftotext extract of published PDF |
| `results.json` | Walk machine results |

## Doubts / known limits

- TOC page numbers still come from Chrome measure + pack offsets on the print window; Index cells in the **published** PDF use text-body splice starts (can disagree slightly on attach books).
- Print-window Save-as-PDF proof still opens after the published download (by design in this PR).
