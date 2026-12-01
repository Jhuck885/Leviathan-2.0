/**
 * A deleted major's added sections stay in the book. When a chapter is shown before them they join it (print
 * files them under that chapter's heading, as before). When none is (the first chapter, or every chapter before
 * it, was deleted), print would put them under an untitled "Section n" stand-in the Table of Contents does not
 * list. Instead they join the NEXT chapter, which takes the deleted one's number (every later chapter moves up
 * one, as any Delete does): they become its first subsections, ahead of its own, in their order, with no level
 * skipped. This is a stored edit made by the Delete (never a print-time rule, so opening a book never renumbers
 * it), with a record (`movedOnDelete`) that lets Restore put every section back exactly as it was.
 */
import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection, SectionLevel } from './om-template';
import { customsForCustomOnlyStep, isSoloPage, majorOfSectionNum, zipCustomSections } from './om-custom-buckets';
import { displayDensifiedFromState, majorEmitStepsFromState, majorHeadingsFromState, type MajorHeading, type MajorHeadingInput } from './om-major-headings';
import { compareSectionNums, depthOf, numberRowsInOrder, reflowSectionNumbers, sectionRowsInOrder } from './om-section-numbering';
import { majorBodyFieldId } from './om-template';
import { addCustomShownEdit, builderEditState, hideSectionsEdit, zipBuilderEdit } from './om-builder-edits';
import { recordRemoved, recordRemovedUnder, restoreClosure, restoreRemoved, restoredEdit, withRemovedAfter, withRemovedUnder } from './om-restore-removed';
import type { MovedPlace, NumberedBefore, SectionOverrides } from './om-section-overrides';

/**
 * One section or text box a Delete moved: its place before (`was`) and after (`now`), and which Delete it was (`seq`,
 * counting up), so moves by later Deletes stack on earlier ones and any Restore order undoes them exactly.
 */
export type MovedItem = { id: string; was: MovedPlace; now: MovedPlace; seq?: number };
/** Major body id ('s1') -> every section and text box of that major's list a Delete moved into the next chapter. */
export type MovedOnDelete = Record<string, { items: MovedItem[] }>;
/** Deleted major's body id -> the template ids that Delete took off the page (not ones removed before it). */
export type RemovedWith = Record<string, string[]>;

const isSection = (c: CustomSection) => !c.box && !c.page && !isSoloPage(c);
const depthOfCustom = (c: CustomSection) => (c.level === 1 ? 1 : depthOf(c.sectionNum) || c.level);
const anchorOf = (c: CustomSection) => String(c.insertAfter || c.sectionNum || '').trim();
type Buckets = Record<number, CustomSection[]>;
const placeIn = (buckets: Buckets, id: string): MovedPlace | null => {
  for (const [k, list] of Object.entries(buckets)) {
    const index = (list || []).findIndex((c) => c.id === id);
    if (index < 0) continue;
    const c = list[index];
    const after = list[index - 1]?.id;
    const before = list[index + 1]?.id;
    return {
      bucket: parseInt(k, 10) || 0,
      index,
      level: c.level as SectionLevel,
      sectionNum: c.sectionNum,
      ...(c.insertAfter ? { insertAfter: c.insertAfter } : {}),
      ...(after ? { after } : {}),
      ...(before ? { before } : {}),
    };
  }
  return null;
};

/** The added sections print would put under an untitled stand-in, per stand-in: [bucket, shown major, sections in order]. */
export function standInGroups(input: MajorHeadingInput): { bucket: number; shown: number; sections: CustomSection[] }[] {
  const dens = displayDensifiedFromState(input).customSections;
  const out: { bucket: number; shown: number; sections: CustomSection[] }[] = [];
  for (const step of majorEmitStepsFromState(input)) {
    if (step.kind !== 'custom') continue;
    const own = customsForCustomOnlyStep(dens[step.bucket] || [], step.shown).filter(isSection);
    if (own.some((c) => c.level === 1)) continue;
    const also = (step.also || []).flatMap((b) => (dens[b] || []).filter((c) => isSection(c) && majorOfSectionNum(c.sectionNum, b) === step.shown));
    const sections = [...own, ...also].sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));
    if (sections.length) out.push({ bucket: step.bucket, shown: step.shown, sections });
  }
  return out;
}

/**
 * The book with every stand-in's sections moved into the chapter after it, as its first subsections. Text boxes on
 * a moved section follow it. Null when there is no stand-in, or no chapter after one to join.
 */
export function joinNextChapter(input: KeepsBook): { customSections: Buckets; numbers: Record<string, string>; moved: MovedOnDelete } | null {
  const { tpl } = input;
  const hidden = input.sectionOverrides.hidden || [];
  let cur: KeepsBook = input;
  const moved: MovedOnDelete = {};
  const tried = new Set<number>();
  for (;;) {
    const g = standInGroups(cur).find((x) => !tried.has(x.bucket));
    if (!g) break;
    tried.add(g.bucket);
    const dens = displayDensifiedFromState(cur);
    const home = new Map<string, number>();
    Object.entries(cur.customSections).forEach(([k, l]) => (l || []).forEach((c) => home.set(c.id, parseInt(k, 10) || 0)));
    const going = new Set(g.sections.map((c) => c.id));
    const goingNums = new Map(dens.customs.filter((c) => going.has(c.id)).map((c) => [c.sectionNum, c.id]));
    // Text boxes go with them: those on a moving section, and any other the stand-in would print (its anchor was
    // deleted), which then sits after the moving section before it (or the first one).
    const isBox = (c: CustomSection) => !isSection(c) && !c.page && !isSoloPage(c);
    const staying = new Set([
      ...dens.customs.filter((c) => isSection(c) && !going.has(c.id)).map((c) => c.sectionNum),
      ...tpl.fixed.filter(([id]) => !hidden.includes(id)).map(([id, , num]) => (dens.numbers[id] || '').trim() || num),
    ]);
    const stepBoxes = new Set((cur.customSections[g.bucket] || []).filter((c) => isBox(c) && !staying.has(anchorOf(c))).map((c) => c.id));
    const boxes = dens.customs.filter((c) => isBox(c) && (goingNums.has(anchorOf(c)) || stepBoxes.has(c.id)));
    const anchorIdOf = (b: CustomSection) => {
      const own = goingNums.get(anchorOf(b));
      if (own) return own;
      const before = g.sections.filter((c) => compareSectionNums(c.sectionNum, anchorOf(b)) <= 0);
      return (before[before.length - 1] || g.sections[0]).id;
    };
    boxes.forEach((b) => going.add(b.id));
    // The chapter they join: the heading print emits right after the stand-in, when it is a real chapter (a
    // template major, or an added level 1), never another stand-in. The same emit steps print and the TOC use.
    const heads = majorHeadingsFromState(cur);
    const at = heads.findIndex((h) => h.customOnly && h.major === g.bucket && h.shown === g.shown);
    const next = at >= 0 ? heads[at + 1] : undefined;
    const real = (h: MajorHeading) => !h.customOnly || dens.customs.some((c) => c.level === 1 && isSection(c) && home.get(c.id) === h.major && majorOfSectionNum(c.sectionNum, h.major) === h.shown);
    if (!next || !real(next)) continue; // no chapter after it: the stand-in stays
    const target = next.major;
    // Added after that heading as the builder's own Add does, while the stand-in still holds them (shown numbers).
    let bk: Buckets = cur.customSections;
    let numbers = dens.numbers;
    const copyOf = new Map<string, string>();
    const stack: { depth: number; level: number }[] = [];
    let prevNum = String(next.shown);
    for (const c of g.sections) {
      const d = depthOfCustom(c);
      while (stack.length && stack[stack.length - 1].depth >= d) stack.pop();
      const level = Math.min(stack.length ? stack[stack.length - 1].level + 1 : 2, 4) as SectionLevel;
      stack.push({ depth: d, level });
      const before = new Set(Object.values(bk).flat().map((x) => x.id));
      const e = addCustomShownEdit({ tpl, customSections: bk, sectionOverrides: { ...cur.sectionOverrides, numbers } }, { major: target, contextNum: prevNum, level, title: String(c.title || ''), content: c.content });
      if ('refused' in e) return null;
      bk = zipBuilderEdit(bk, e, tpl.fixed);
      numbers = e.numbers;
      const added = e.customs.find((x) => !before.has(x.id))!;
      copyOf.set(added.id, c.id);
      prevNum = added.sectionNum;
    }
    // Then the stand-in's sections leave it: each copy takes its section's id and text.
    const original = new Map(Object.values(cur.customSections).flat().map((c) => [c.id, c]));
    bk = Object.fromEntries(
      Object.entries(bk).map(([k, l]) => [
        k,
        (l || [])
          .filter((x) => !going.has(x.id))
          .map((x) => {
            const id = copyOf.get(x.id);
            if (!id) return x;
            const { insertAfter: _drop, ...keep } = original.get(id)!;
            void _drop;
            return { ...keep, level: x.level, sectionNum: x.sectionNum, ...(x.insertAfter ? { insertAfter: x.insertAfter } : {}) } as CustomSection;
          }),
      ])
    );
    const flowed = reflowSectionNumbers(tpl.fixed, Object.values(bk).flat(), numbers, hidden, tpl.parentHeadings || {});
    bk = zipCustomSections(bk, flowed.customs);
    numbers = flowed.numberOverrides;
    const numOf = new Map(Object.values(bk).flat().filter((c) => going.has(c.id)).map((c) => [c.id, c.sectionNum]));
    // Text boxes follow the section they sat on.
    boxes.forEach((b) => {
      const orig = cur.customSections[home.get(b.id)!]!.find((x) => x.id === b.id)!;
      const to = numOf.get(anchorIdOf(b))!;
      const nb = { ...orig, sectionNum: to, ...(orig.insertAfter ? { insertAfter: to } : {}) } as CustomSection;
      bk = { ...bk, [target]: [...(bk[target] || []), nb] };
    });
    const final = reflowSectionNumbers(tpl.fixed, Object.values(bk).flat(), numbers, hidden, tpl.parentHeadings || {});
    bk = zipCustomSections(bk, final.customs);
    const items: MovedItem[] = [];
    going.forEach((id) => {
      const was = placeIn(cur.customSections, id);
      const now = placeIn(bk, id);
      if (was && now) items.push({ id, was, now });
    });
    const key = majorBodyFieldId(g.bucket);
    moved[key] = { items: [...(moved[key]?.items || []), ...items] };
    cur = { ...cur, customSections: bk, sectionOverrides: { ...cur.sectionOverrides, numbers: final.numberOverrides } };
  }
  if (!Object.keys(moved).length) return null;
  return { customSections: cur.customSections, numbers: cur.sectionOverrides.numbers || {}, moved };
}

/**
 * Put back what the Deletes of the majors being restored moved. A section or text box goes back to its old list,
 * place, level and number while it is still in the chapter the Delete put it in (the person's own later move wins).
 */
export function revertMoves(
  buckets: Buckets,
  record: MovedOnDelete | undefined,
  majorIds: string[]
): { customSections: Buckets; movedOnDelete?: MovedOnDelete; back: string[] } {
  if (!record) return { customSections: buckets, back: [] };
  const go = new Set(Object.keys(record).filter((k) => majorIds.includes(k)));
  if (!go.size) return { customSections: buckets, movedOnDelete: record, back: [] };
  // Each section's moves, Delete by Delete. Restoring a major undoes its move and every later one stacked on it.
  const chains = new Map<string, { key: string; it: MovedItem }[]>();
  Object.entries(record).forEach(([key, r]) => r.items.forEach((it) => chains.set(it.id, [...(chains.get(it.id) || []), { key, it }])));
  chains.forEach((ch) => ch.sort((a, b) => (a.it.seq ?? 0) - (b.it.seq ?? 0)));
  const undo = new Map<string, { from: MovedItem; last: MovedItem }>();
  chains.forEach((ch, id) => {
    const first = ch.find((x) => go.has(x.key));
    if (first) undo.set(id, { from: first.it, last: ch[ch.length - 1].it });
  });
  const out: Buckets = {};
  const returning: { it: MovedItem; c: CustomSection }[] = [];
  Object.entries(buckets).forEach(([k, list]) => {
    const b = parseInt(k, 10) || 0;
    out[b] = [];
    (list || []).forEach((c) => {
      const u = undo.get(c.id);
      if (u && b === u.last.now.bucket && c.level === u.last.now.level) returning.push({ it: u.from, c });
      else out[b].push(c);
    });
  });
  returning
    .sort((a, b) => a.it.was.index - b.it.was.index)
    .forEach(({ it, c }) => {
      const { insertAfter: _drop, ...rest } = c;
      void _drop;
      const list = out[it.was.bucket] || (out[it.was.bucket] = []);
      const after = it.was.after ? list.findIndex((x) => x.id === it.was.after) : -1;
      const before = it.was.before ? list.findIndex((x) => x.id === it.was.before) : -1;
      const at = after >= 0 ? after + 1 : before >= 0 ? before : Math.min(it.was.index, list.length);
      list.splice(at, 0, { ...rest, level: it.was.level, sectionNum: it.was.sectionNum, ...(it.was.insertAfter !== undefined ? { insertAfter: it.was.insertAfter } : {}) } as CustomSection);
    });
  Object.keys(out).forEach((k) => {
    if (!out[Number(k)].length && !buckets[Number(k)]?.length) delete out[Number(k)];
  });
  // The undone moves leave every record: the restored majors' and the later ones stacked on them.
  const left: MovedOnDelete = {};
  Object.entries(record).forEach(([key, r]) => {
    if (go.has(key)) return;
    const items = r.items.filter((it) => {
      const u = undo.get(it.id);
      return !u || (it.seq ?? 0) < (u.from.seq ?? 0);
    });
    if (items.length) left[key] = { items };
  });
  return { customSections: out, ...(Object.keys(left).length ? { movedOnDelete: left } : {}), back: returning.map((r) => r.c.id) };
}

/** The records without any move of these sections. */
function forgetMoves(record: MovedOnDelete | undefined, ids: Set<string>): MovedOnDelete | undefined {
  if (!record || !ids.size) return record;
  const out: MovedOnDelete = {};
  Object.entries(record).forEach(([k, r]) => {
    const items = r.items.filter((it) => !ids.has(it.id));
    if (items.length) out[k] = { items };
  });
  return Object.keys(out).length ? out : undefined;
}

/**
 * The records with each section's latest move ending where it is now. A Delete or Restore that renumbers or
 * re-files a moved section (it joins the chapter before once that chapter is back) moves it, not the person;
 * so a later Restore still finds it and takes it back. A section the person moved since stays where they put it.
 */
export function followMoves(record: MovedOnDelete | undefined, before: Buckets, after: Buckets, except: Set<string> = new Set()): MovedOnDelete | undefined {
  if (!record) return record;
  const last = new Map<string, MovedItem>();
  Object.values(record).forEach((r) => r.items.forEach((it) => {
    const cur = last.get(it.id);
    if (!cur || (it.seq ?? 0) >= (cur.seq ?? 0)) last.set(it.id, it);
  }));
  const out: MovedOnDelete = {};
  Object.entries(record).forEach(([k, r]) => {
    out[k] = {
      items: r.items.map((it) => {
        if (last.get(it.id) !== it || except.has(it.id)) return it;
        const was = placeIn(before, it.id);
        const now = placeIn(after, it.id);
        // Only a section still where the record left it is followed.
        if (!was || !now || was.bucket !== it.now.bucket || was.level !== it.now.level) return it;
        return { ...it, now };
      }),
    };
  });
  return out;
}

/**
 * The template ids that must stay removed when `ids` are restored: a major restored by its own row brings back only
 * what its Delete took off the page; sections removed before that Delete stay removed (they keep their own rows).
 */
export function stayRemovedOnRestore(fixed: FixedSection[], hidden: string[], ids: string[], removedWith: RemovedWith | undefined): string[] {
  if (!removedWith) return [];
  const asked = new Set(ids);
  const stay: string[] = [];
  ids.forEach((id) => {
    const took = removedWith[id];
    if (!took) return;
    const m = /^s(\d+)$/.exec(id);
    if (!m) return;
    const prefix = m[1] + '.';
    fixed.forEach(([fid, , num]) => {
      if (!num.startsWith(prefix) || !hidden.includes(fid) || took.includes(fid) || asked.has(fid)) return;
      stay.push(fid);
    });
    hidden.filter((h) => h.startsWith(`parent:${m[1]}.`) && !took.includes(h) && !asked.has(h)).forEach((h) => stay.push(h));
  });
  return stay;
}

/** Records for majors still deleted (Restore dropped the rest). */
export function keepRecordsFor<T>(record: Record<string, T> | undefined, hidden: string[]): Record<string, T> | undefined {
  if (!record) return undefined;
  const left = Object.fromEntries(Object.entries(record).filter(([k]) => hidden.includes(k)));
  return Object.keys(left).length ? left : undefined;
}

/** The builder's book as the Delete and Restore edits see it. */
export type KeepsBook = {
  tpl: { fixed: FixedSection[]; parentHeadings: Record<string, string> } & MajorHeadingInput['tpl'];
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
};

/**
 * Delete (hide) template sections, as the builder's Delete does, with the records Restore needs. With `joinNext`
 * (a major's Delete), added sections a stand-in would hold move into the next chapter instead.
 */
export function hideSectionsBookEdit(book: KeepsBook, ids: string[], opts: { joinNext?: boolean } = {}): { customSections: Buckets; sectionOverrides: SectionOverrides } {
  const { tpl, customSections, sectionOverrides: so } = book;
  const st = builderEditState(customSections, { numbers: so.numbers, hidden: so.hidden });
  const e = hideSectionsEdit(tpl, st, ids);
  const layout = { fixed: tpl.fixed, customs: st.customs, numberOverrides: st.numbers, parentTitles: tpl.parentHeadings };
  const removedAfter = recordRemoved(layout, so.hidden, e.hidden, so.removedAfter);
  const removedUnder = recordRemovedUnder(layout, so.hidden, e.hidden, so.removedUnder);
  let buckets = zipBuilderEdit(customSections, e, tpl.fixed);
  let next: SectionOverrides = withRemovedUnder(withRemovedAfter({ ...so, hidden: e.hidden, numbers: e.numbers }, removedAfter), removedUnder);
  if (so.movedOnDelete) next = { ...next, movedOnDelete: followMoves(so.movedOnDelete, customSections, buckets) };
  const majors = ids.filter((id) => /^s\d+$/.test(id) && !so.hidden.includes(id));
  if (!opts.joinNext || !majors.length) return { customSections: buckets, sectionOverrides: next };
  // What this Delete took off the page, so restoring the major brings back only that.
  const took = e.hidden.filter((id) => !so.hidden.includes(id));
  const removedWith: RemovedWith = { ...(so.removedWith || {}) };
  majors.forEach((m) => {
    const n = m.slice(1);
    removedWith[m] = took.filter((id) => id === m || templateNumOfId(id, tpl.fixed).startsWith(n + '.'));
  });
  // The numbering before this Delete (one that moves nothing too: a later one may), so Restore can give back these
  // exact stored numbers once the outline is the same.
  const before: NumberedBefore = {
    numbers: { ...(so.numbers || {}) },
    nums: Object.fromEntries(Object.values(customSections).flat().map((c) => [c.id, c.sectionNum])),
    anchors: Object.fromEntries(Object.values(customSections).flat().filter((c) => c.insertAfter !== undefined).map((c) => [c.id, c.insertAfter as string])),
    lists: Object.keys(customSections).map(Number),
  };
  // Oldest first (a major deleted again goes last): Restore tries the oldest, the book as it was before them all.
  const beforeDelete: Record<string, NumberedBefore> = {
    ...Object.fromEntries(Object.entries(so.beforeDelete || {}).filter(([m]) => !majors.includes(m))),
    ...Object.fromEntries(majors.map((m) => [m, before])),
  };
  next = { ...next, removedWith, beforeDelete };
  const j = joinNextChapter({ tpl, customSections: buckets, sectionOverrides: next });
  if (!j) return { customSections: buckets, sectionOverrides: next };
  // This Delete's moves stack on the earlier ones (a list moved again keeps both moves, in order).
  const joined = new Set(Object.values(j.moved).flatMap((r) => r.items.map((it) => it.id)));
  const prev = followMoves(next.movedOnDelete, buckets, j.customSections, joined) || {};
  buckets = j.customSections;
  const seq = 1 + Math.max(0, ...Object.values(prev).flatMap((r) => r.items.map((it) => it.seq ?? 0)));
  const movedOnDelete: MovedOnDelete = { ...prev };
  Object.entries(j.moved).forEach(([k, r]) => {
    movedOnDelete[k] = { items: [...(prev[k]?.items || []), ...r.items.map((it) => ({ ...it, seq }))] };
  });
  next = { ...next, numbers: j.numbers, movedOnDelete };
  return { customSections: buckets, sectionOverrides: next };
}

/** Restore removed sections, as the builder's Restore does: moves undone first, then each section back in place. */
export function restoreSectionsBookEdit(book: KeepsBook, ids: string[]): { customSections: Buckets; sectionOverrides: SectionOverrides; restored: string[] } {
  const { tpl, customSections, sectionOverrides: so } = book;
  const closure = restoreClosure(ids, so.hidden, tpl.fixed);
  const majorsBack = closure.filter((id) => /^s\d+$/.test(id));
  const reverted = revertMoves(customSections, so.movedOnDelete, majorsBack);
  // Moved back, the sections are numbered as the book is now (still without the majors being restored), as a
  // Delete that kept them in place would have left them: in their own major's place, ahead of the next chapter
  // shown. The restore then brings each back from there.
  let start = reverted.customSections;
  let numbers = so.numbers || {};
  if (reverted.back.length) {
    const back = new Set(reverted.back);
    const all = Object.values(start).flat();
    const listOf = new Map(Object.entries(start).flatMap(([k, l]) => (l || []).map((c) => [c.id, parseInt(k, 10) || 0] as const)));
    const rows = sectionRowsInOrder(tpl.fixed, all.filter((c) => !back.has(c.id)), numbers, so.hidden, tpl.parentHeadings || {});
    Object.entries(start)
      .map(([k, l]) => [parseInt(k, 10) || 0, (l || []).filter((c) => back.has(c.id) && isSection(c))] as const)
      .filter(([, l]) => l.length)
      .sort((a, b) => a[0] - b[0])
      .forEach(([major, l]) => {
        // Before the next chapter heading: a later template major, or an added level 1 filed with or after it.
        const at = rows.findIndex((r) =>
          r.kind === 'custom'
            ? r.depth === 1 && (listOf.get(r.id) ?? 0) >= major
            : (parseInt(templateNumOfId(r.id, tpl.fixed), 10) || 0) > major
        );
        const mine = l.map((c) => ({ kind: 'custom' as const, id: c.id, num: c.sectionNum, depth: depthOf(c.sectionNum) || c.level }));
        rows.splice(at < 0 ? rows.length : at, 0, ...mine);
      });
    const flowed = numberRowsInOrder(all, rows);
    start = zipBuilderEdit(start, { customs: flowed.customs, numbers: { ...numbers, ...flowed.numberOverrides }, hidden: so.hidden, was: { numbers, hidden: so.hidden } }, tpl.fixed);
    numbers = { ...numbers, ...flowed.numberOverrides };
  }
  const stay = stayRemovedOnRestore(tpl.fixed, so.hidden, ids, so.removedWith);
  const res = restoreRemoved(
    { fixed: tpl.fixed, customs: Object.values(start).flat(), numberOverrides: numbers, parentTitles: tpl.parentHeadings },
    so.hidden,
    ids,
    so.removedAfter,
    so.removedUnder,
    stay
  );
  if (!res.restored.length) return { customSections, sectionOverrides: so, restored: [] };
  const e = restoredEdit({ numbers, hidden: so.hidden }, res);
  // The reverted places are the starting point the pages follow from.
  const zipped = zipBuilderEdit(start, e, tpl.fixed);
  // A list the restore emptied (its sections went home) or made empty is dropped; an empty list the book had stays.
  let buckets = Object.fromEntries(
    Object.entries(zipped).filter(([k, l]) => (l || []).length || (k in customSections && !(customSections[Number(k)] || []).length))
  ) as Buckets;
  // A moved section a restored section takes back as its own (removedUnder) is home again: its later moves are
  // void, it keeps the anchor it had before the first of them, and it sits in its list in number order.
  const home = new Set(res.restored.flatMap((id) => so.removedUnder?.[id] || []));
  const firstWas = new Map<string, MovedPlace>();
  Object.values(reverted.movedOnDelete || {}).forEach((r) =>
    r.items.forEach((it) => {
      if (!home.has(it.id)) return;
      const cur = firstWas.get(it.id) && [...Object.values(reverted.movedOnDelete || {})].flatMap((x) => x.items).find((x) => x.id === it.id && x.was === firstWas.get(it.id));
      if (!cur || (it.seq ?? 0) < (cur.seq ?? 0)) firstWas.set(it.id, it.was);
    })
  );
  if (firstWas.size) {
    buckets = Object.fromEntries(
      Object.entries(buckets).map(([k, l]) => {
        let list = l.map((c) => {
          const was = firstWas.get(c.id);
          if (!was) return c;
          const { insertAfter: _drop, ...rest } = c;
          void _drop;
          return (was.insertAfter !== undefined ? { ...rest, insertAfter: was.insertAfter } : rest) as CustomSection;
        });
        list.filter((c) => firstWas.has(c.id)).forEach((c) => {
          list = list.filter((x) => x.id !== c.id);
          const at = list.findIndex((x) => isSection(x) && compareSectionNums(x.sectionNum, c.sectionNum) > 0);
          list.splice(at < 0 ? list.length : at, 0, c);
        });
        return [k, list];
      })
    );
  }
  let finalNumbers = res.numberOverrides;
  // Back to the outline of the book before a Delete: its exact stored numbering comes back. The oldest Delete's
  // first, so a book back to how it was before them all gets that numbering, not an in-between one.
  const snaps = so.beforeDelete || {};
  for (const k of Object.keys(snaps)) {
    const hit = sameOutline(tpl, buckets, finalNumbers, res.hidden, snaps[k]);
    if (!hit) continue;
    buckets = hit;
    finalNumbers = snaps[k].numbers;
    break;
  }
  // Kept while any of those Deletes is still not restored (a later restore can still come back to its outline).
  const beforeDelete = Object.keys(snaps).some((m) => res.hidden.includes(m)) ? snaps : undefined;
  const base = withRemovedUnder(withRemovedAfter({ ...so, hidden: res.hidden, numbers: finalNumbers }, res.removedAfter), res.removedUnder);
  const { movedOnDelete: _m, removedWith: _w, beforeDelete: _b, ...rest } = base;
  void _m;
  void _w;
  void _b;
  // Followed from where the undo left each section: placing it ahead of the next chapter and the restore itself are
  // this Restore's own moves (not the person's), so a section they re-file keeps its record.
  const movedOnDelete = keepRecordsFor(followMoves(forgetMoves(reverted.movedOnDelete, home), reverted.customSections, buckets), res.hidden);
  const removedWith = keepRecordsFor(so.removedWith, res.hidden);
  return {
    customSections: buckets,
    sectionOverrides: { ...rest, ...(movedOnDelete ? { movedOnDelete } : {}), ...(removedWith ? { removedWith } : {}), ...(beforeDelete ? { beforeDelete } : {}) } as SectionOverrides,
    restored: res.restored,
  };
}

/**
 * The lists with the numbering stored before a Delete, when the book has the same sections and prints the same
 * outline with it (both number the same once densified); null otherwise (a section added or changed since).
 */
function sameOutline(tpl: KeepsBook['tpl'], buckets: Buckets, numbers: Record<string, string>, hidden: string[], snap: NumberedBefore): Buckets | null {
  const all = Object.values(buckets).flat();
  if (all.length !== Object.keys(snap.nums).length || all.some((c) => !(c.id in snap.nums))) return null;
  const then = Object.fromEntries(
    Object.entries(buckets)
      .filter(([k, l]) => (l || []).length || snap.lists.includes(Number(k)))
      .map(([k, l]) => [
        k,
        (l || []).map((c) => {
          const { insertAfter: _drop, ...rest } = c;
          void _drop;
          return { ...rest, sectionNum: snap.nums[c.id], ...(c.id in snap.anchors ? { insertAfter: snap.anchors[c.id] } : {}) } as CustomSection;
        }),
      ])
  ) as Buckets;
  const dense = (b: Buckets, n: Record<string, string>) => {
    const f = reflowSectionNumbers(tpl.fixed, Object.values(b).flat(), n, hidden, tpl.parentHeadings || {});
    const nums = Object.fromEntries(f.customs.map((c) => [c.id, `${c.sectionNum}|${c.insertAfter ?? ''}|${c.level}`]));
    return JSON.stringify([Object.entries(f.numberOverrides).sort(), Object.entries(nums).sort()]);
  };
  return dense(then, snap.numbers) === dense(buckets, numbers) ? then : null;
}

function templateNumOfId(id: string, fixed: FixedSection[]): string {
  const hit = fixed.find(([fid]) => fid === id);
  if (hit) return hit[2];
  if (id.startsWith('parent:')) return id.slice(7);
  return '';
}

/** What a major's Delete moves, with the numbers print gives after it: the chapter they join and theirs, in order. */
export type MajorDeleteJoin = { chapterNum: string; chapterTitle: string; sections: { title: string; num: string }[] };

export function majorDeleteJoin(book: KeepsBook, ids: string[]): MajorDeleteJoin | null {
  const after = { ...book, ...hideSectionsBookEdit(book, ids, { joinNext: true }) };
  const was = book.sectionOverrides.movedOnDelete || {};
  const fresh = Object.entries(after.sectionOverrides.movedOnDelete || {}).filter(([k]) => !was[k]);
  if (!fresh.length) return null;
  const movedIds = new Set(fresh.flatMap(([, r]) => r.items.map((it) => it.id)));
  const shown = displayDensifiedFromState(after).customs.filter((c) => movedIds.has(c.id) && isSection(c));
  if (!shown.length) return null;
  shown.sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));
  const major = majorOfSectionNum(shown[0].sectionNum, 0);
  const head = majorHeadingsFromState(after).find((h) => h.shown === major);
  return {
    chapterNum: head?.num || `${major}.0`,
    chapterTitle: head?.title || '',
    sections: shown.map((c) => ({ title: String(c.title || ''), num: c.sectionNum })),
  };
}

/** Restore rows for deleted majors whose Delete moved added sections: Restore puts them back. Keyed by body id. */
export function movedRestoreLabels(book: KeepsBook, items: { id: string; num: string; title: string }[]): Record<string, string> {
  const rec = book.sectionOverrides.movedOnDelete;
  if (!rec) return {};
  const out: Record<string, string> = {};
  items.forEach((item) => {
    if (!rec[item.id]) return;
    out[item.id] = `Section ${/\./.test(item.num) ? item.num : item.num + '.0'} \u2014 ${item.title} (restoring moves your added sections back)`;
  });
  return out;
}
