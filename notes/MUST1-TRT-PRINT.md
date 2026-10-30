# Must 1 — TRT print missing Warranty parent (Designer HOLD on #155)

## Verdict for #155
**No print change in #155.** Same behavior on main `9d9ef8e`, current main `12b7cd0`, and `ca87fff`. Cheaky call not needed for this PR.

## What Designer saw
Our earlier TRT shot (`shots/trt-9999997-surfaces.*`) showed print body `1.4 → 1.5.1 → 1.5.2` with no `1.5 Warranty` parent, while bar/TOC/nav showed `1.5`. That shot was **invalid evidence**: the render script called `selectOmTemplate(ctxObject)` (wrong arity — first arg must be `projectType`). That fell through to **FTX fixed** (has `s1_7_1` / template `1.7.x`) while `buildOmDocumentHtml` → `printModel` → `getOmTemplate` (= `selectOmTemplate`) for TRT+`plh-goby` loaded the **WET** bundle whose `parentHeadings` has **no `'1.7'`**.

## Cause (file:line)
`src/lib/om-document-html.ts` ~839–843 (unchanged on main and #155):

```ts
const parentTitle = tpl.parentHeadings[templateParent];
if (parentTitle && !emittedParents.has(templateParent)) {
```

When `opts.fixed` still contains densified Warranty kids (`1.7.1` → `1.5.1`) but `tpl.parentHeadings['1.7']` is missing, kids print and the **parent heading is skipped**. Reproduced identically on `9d9ef8e`, `12b7cd0`, and `ca87fff` as `TRT-plh+FTXfixed`: chain `1.4 → 1.5.1 → 1.5.2`.

## One-builder? (FB vs TRT)
**Not a live one-builder divergence** when the template matches the fixed list:

| Session | parent `1.5` after hide 1.5+1.6? |
|---------|----------------------------------|
| FB (FTX) | yes — `1.4 → 1.5 → 1.5.1 → 1.5.2` |
| TRT `ro-template` (PS-shaped RO) | yes — same |
| TRT `plh-goby` (WET) | N/A — no Warranty / no `1.5`/`1.6` slots / no `s1_7_*` |
| Mismatched FTX fixed + TRT wet tpl | **no** parent (shot bug / latent misuse) |

FB prints the parent via the shared L3→parent path, not the PS-only force block.

## Related (do not change in #155)
`om-document-html.ts:926` — `if (isPs && n === 1 && !wsp)` force-emits Warranty parent for **PS only**. Latent parity smell; FB/TRT-ro already get the parent from the L3 path. Changing print needs Cheaky.

## Smallest shared-path fix (for a later PR if Cheaky wants)
When emitting a parent for an L3 whose `templateParent` is absent from `tpl.parentHeadings`, derive the title from the same source the builder uses (e.g. `officialToc` / fixed titles / `parentSlotId` title), **or** ensure callers never pass a `fixed` list from a different bundle than `getOmTemplate`. Do not special-case `projectType === 'TRT'`.

## Cheaky ruling (2026-10-30)
Check TRT print on main `12b7cd0` (#154). If predates #155, leave print untouched in #155; follow-up PR: print uses same section list as TOC + test every TOC entry prints.

### Re-check (correct API)
| SHA | FB parent1.5 | TRT-ro parent1.5 | TRT-plh+FTXfixed (mismatch) |
|-----|--------------|------------------|-----------------------------|
| main `12b7cd0` | true · `1.4 → 1.5 → 1.5.1 → 1.5.2` | true · same | false · `1.4 → 1.5.1 → 1.5.2` |
| PR `ad9606c` | true · same | true · same | false · same |

**#155 did not cause the drop.** Matching-template TRT-ro/FB print the Warranty parent on main and on this PR. Leave print untouched. Latent mismatch / TOC↔print parity is the follow-up Cheaky described.
