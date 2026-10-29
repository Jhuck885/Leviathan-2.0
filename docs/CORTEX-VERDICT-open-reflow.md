# Cortex offline verdict (VERT draft `cmvsuuipk0001l108vkf2eb44` / FB-CTX-OMM-REV0.1)

**Checked:** America/Chicago Thu Oct 29, 2026 ~2:30 PM  
**Commits:** `511413e` (#148 merge) and `e1a585c` (pre-#148)  
**Script:** `cortex-offline-check.mts` → `applyDraftToState` + `reflowSectionNumbers` on exact prod state  
**Results:** `cortex-result-511413e.json`, `cortex-result-e1a585c.json`

## State under test
- Template: `ps-go-by` (projectType FB, `psTemplateId: ps-go-by`)
- `ctx.sectionOverrides.numbers`: dense 45-key map  
  - `s1..s11` → `1..11`  
  - `s1_5` → `1.6`, `s1_6` → `1.7`, `s1_7_*` → `1.8.*`  
  - `parent:1.3` → `1.3`, `parent:1.7` → `1.8`
- `customSections`:
  - key `1`: L2 "Component Specification" `sectionNum 1.5`, `insertAfter 1.4`
  - key `12`: legacy L1 "Technical Specifications" `sectionNum 12`, **`insertAfter 1.8.2`**, children 12.1 / 12.2

## Verdict

| Question | 511413e (#148) | e1a585c (pre) |
|---|---|---|
| Opening changes stored numbers map? | **NO** (`mapChanged=false`, 0 diffs) | **NO** |
| Opening changes shown numbers? | **NO** | **NO** |
| Does 12.0 stay 12? | **YES** (`sectionNum` stays `"12"`, children `12.1`/`12.2`) | **YES** |
| Component Spec stays 1.5? | **YES** | **YES** |

**Cortex is safe on open/edit densify path for both commits.**  
Stored map already equals densify output (intentional 1.5 / 1.8 gaps preserved), so #148 Should1 keeps the stored object; pre-#148 also reflows to the same bytes. Legacy L1 `12` with `insertAfter: "1.8.2"` is **not** intercalated to major 2 on open.

## Note on `insertAfter: 1.8.2`
His L1 `12.0` says `insertAfter: "1.8.2"` — he meant it to sit after 1.8.2. That placement became major **12** under the **original** L1-append bug (end-of-book major), not mid-book intercalation. Offline open does **not** rewrite that to 2.0.

## Not claimed here
- AutoSave / `updatedAt` churn on a live open (no live VERT open; offline setters only).
- Edit-after-open paths that call insert/reflow with a *new* L1 after 1.8.2 (that would exercise intercalate, separate from open).
