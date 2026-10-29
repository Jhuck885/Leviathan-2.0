# Root cause — 9999997 / #148 prod FAIL triage

## What failed in prod
Legacy WET open densified a **gapped** `sectionOverrides.numbers` map and AutoSave wrote it back (`updatedAt` bump). Shown majors collapsed (e.g. template `s3` that was shown as `4.0` → `3.0`). Empty-`{}` books keep `{}` under #148 but can still bump `updatedAt` from other open patches. Mid-book L1 insert TOC/API OK; body h2 can skip `SECTION 4.0` (separate render issue).

## Root cause (numbers collapse)
`applyDraftToState` always runs `reflowSectionNumbers`, then decides what to persist:

- **Pre-#148 (`e1a585c`):** always `numbers: flowed.numberOverrides` → every open densifies.
- **#148 (`511413e`):** keep stored map only if (a) raw is `{}` and densify is identity, or (b) `stableNumberOverridesJson(raw) === densified`. **Else persist densified.**

So intentional / legacy **gapped** maps (FMT145 / WET master style: `s3→"4"`, …) are **not** stable vs densify → open **rewrites** the map and **changes shown numbers**. This densify-on-open behavior is **pre-existing**; #148 only stopped the `{}` identity migration, not gapped-map collapse.

Offline probe on `511413e`: gapped `s3:"4"` → after open `s3:"3"` (`mapChanged=true`).

## Cortex (VERT) — not in the blast radius for open
Cortex’s stored map is already densify-stable (gaps from custom 1.5 / parent 1.8 match reflow). Offline on both commits: **no map change, no shown-number change, 12 stays 12.**  
His `insertAfter: "1.8.2"` on L1 12 is the **original bug’s** end-of-book placement, not a mid-book intercalate-on-open.

## AutoSave `updatedAt`
Any open that changes `sectionOverrides` (or other draft fields via setters) arms AutoSave (~10s). Densify rewrite ⇒ guaranteed bump. Even when numbers are preserved, other open-time patches can still dirty the draft (seen on `{}` books) — treat as related but not solely #148.

## Mid-body h2 skip 4.0
TOC/API reflect intercalated majors; canvas/body h2 path can omit the new major’s `SECTION N.0` heading. Likely separate from numbers densify; needs fix on `lev2-l1-open-reflow-fix` if still repro’d.

## Fix plan (do not implement in this run)
1. **Preserve non-identity stored numbers on open** when densify would only “collapse gaps” without an explicit user renumber — e.g. keep raw whenever every stored key’s *shown* value is already authoritative, or only densify when customs/anchors actually moved.
2. Narrow Should1: never replace a non-empty stored map with densify unless `insert`/`delete`/`renumber` ran this session (open = read-only for numbers).
3. Gate AutoSave: skip write if stable snapshot of numbers+customs+fields unchanged after open.
4. Fix mid-body L1 heading render (h2 `SECTION N.0`) on intercalate.
5. Branch `lev2-l1-open-reflow-fix` off `511413e`; offline fixtures: Cortex (no-op), FMT145-gapped (preserve), `{}` identity; no VERT live open; one PR, don’t merge until VERT sign-off.

## SECTION 4.0 body skip (pinned)

Mid-book L1 intercalate: TOC/`buildEffectiveToc` lists the new major, but print body can omit its h2.

### Paths
| Surface | File:line | How heading number is chosen |
|---|---|---|
| TOC | `src/lib/om-section-overrides.ts:196` `buildEffectiveToc` | `resolveSectionNum` / entry.num via overrides.numbers |
| Canvas template major bar | `src/components/OmBuilderCanvas.tsx:923-924` | `displaySectionNum(sectionOverrides.numbers?.[majorId] \|\| String(major))` — `majorId = majorBodyFieldId(major)` (`sN`) |
| Canvas custom L1 | `src/components/CustomSectionsBlock.tsx:168-217` | `displaySectionNum(s.sectionNum)` → `SECTION {shownNum}` |
| Canvas major order | `src/lib/om-custom-buckets.ts:234` `canvasMajors` | customOnly step for intercalated L1 |
| Print body | `src/lib/om-document-html.ts:406-411` `addHeading` → `om-major-heading` h2 | densified `healedNumbers` at `:269-276`, then emit loop |
| Print emit order | `src/lib/om-document-html.ts:977-1055` | parallel to `canvasMajors` but **not shared** |

### Skip mechanism
After a template major emits, `renderedMajors.add(n)` (`emitTemplateMajor`, ~line 747).  
Custom intercalate steps use the **same bucket** as that template (L1 filed under insert-after major). The final loop (`~1055`):

```ts
if (!renderedMajors.has(step.bucket)) emitExtraMajor(step.bucket);
```

skips the custom step when the bucket was already rendered — so **SECTION 4.0** (intercalated L1) never gets `emitExtraMajor` / `renderCustom` heading, while TOC still lists 4.0.

Canvas does **not** share this guard: `onlyCustom` branch always mounts `CustomSectionsBlock`. Print body and canvas can disagree; print densify (`healedNumbers`) can also disagree with stored/TOC numbers on gapped maps.
