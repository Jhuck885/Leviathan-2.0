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
import { displayDensifiedFromState, majorEmitStepsFromState, majorHeadingsFromState, type MajorHeadingInput } from './om-major-headings';
import { compareSectionNums, depthOf, reflowSectionNumbers } from './om-section-numbering';
import { majorBodyFieldId } from './om-template';
import { addCustomEdit, builderEditState, hideSectionsEdit, zipBuilderEdit } from './om-builder-edits';
import { recordRemoved, recordRemovedUnder, restoreClosure, restoreRemoved, restoredEdit, withRemovedAfter, withRemovedUnder } from './om-restore-removed';
import type { MovedPlace, SectionOverrides } from './om-section-overrides';
import { isProtectedBook } from './om-local-book-cache';

/** One section or text box the Delete moved: its place before (`was`) and after (`now`). */
export type MovedItem = { id: string; was: MovedPlace; now: MovedPlace };
/** Deleted major's body id ('s1') -> every section and text box its Delete moved into the next chapter. */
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
    return { bucket: parseInt(k, 10) || 0, index, level: c.level as SectionLevel, sectionNum: c.sectionNum, ...(c.insertAfter ? { insertAfter: c.insertAfter } : {}) };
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
    // The book without them: the stand-in is gone and the next chapter has taken its number.
    const rest = dens.customs.filter((c) => !going.has(c.id));
    const flowed = reflowSectionNumbers(tpl.fixed, rest, dens.numbers, hidden, tpl.parentHeadings || {});
    const T = String(g.shown);
    const tplTarget = tpl.fixed.find(([id, lvl, num]) => lvl === 1 && !hidden.includes(id) && ((flowed.numberOverrides[id] || '').trim() || num) === T);
    const customTarget = flowed.customs.find((c) => c.level === 1 && isSection(c) && c.sectionNum === T);
    if (!tplTarget && !customTarget) continue; // no chapter after it: the stand-in stays
    const target = tplTarget ? parseInt(tplTarget[0].slice(1), 10) : home.get(customTarget!.id)!;
    let bk: Buckets = zipCustomSections(
      Object.fromEntries(Object.entries(cur.customSections).map(([k, l]) => [k, (l || []).filter((c) => !going.has(c.id))])),
      flowed.customs
    );
    let numbers = flowed.numberOverrides;
    // New levels: the old tree, its top at level 2 under the chapter, no level skipped.
    const stack: { depth: number; level: number }[] = [];
    const numOf = new Map<string, string>();
    let prevNum = T;
    for (const c of g.sections) {
      const d = depthOfCustom(c);
      while (stack.length && stack[stack.length - 1].depth >= d) stack.pop();
      const level = Math.min(stack.length ? stack[stack.length - 1].level + 1 : 2, 4) as SectionLevel;
      stack.push({ depth: d, level });
      const before = new Set(Object.values(bk).flat().map((x) => x.id));
      const e = addCustomEdit(tpl.fixed, builderEditState(bk, { numbers, hidden }), { major: target, contextNum: prevNum, level, title: String(c.title || ''), content: c.content });
      if ('refused' in e) return null;
      bk = zipBuilderEdit(bk, e, tpl.fixed);
      numbers = e.numbers;
      const added = Object.values(bk).flat().find((x) => !before.has(x.id))!;
      const orig = cur.customSections[home.get(c.id)!]!.find((x) => x.id === c.id)!;
      const { insertAfter: _drop, ...keep } = orig;
      void _drop;
      const placed = { ...keep, level, sectionNum: added.sectionNum, ...(added.insertAfter ? { insertAfter: added.insertAfter } : {}) } as CustomSection;
      bk = Object.fromEntries(Object.entries(bk).map(([k, l]) => [k, l.map((x) => (x.id === added.id ? placed : x))]));
      numOf.set(c.id, added.sectionNum);
      prevNum = added.sectionNum;
    }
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
export function revertMoves(buckets: Buckets, record: MovedOnDelete | undefined, majorIds: string[]): { customSections: Buckets; movedOnDelete?: MovedOnDelete } {
  if (!record) return { customSections: buckets };
  const go = Object.keys(record).filter((k) => majorIds.includes(k));
  if (!go.length) return { customSections: buckets, movedOnDelete: record };
  const back = new Map<string, MovedItem>();
  go.forEach((k) => record[k].items.forEach((it) => back.set(it.id, it)));
  const out: Buckets = {};
  const returning: { it: MovedItem; c: CustomSection }[] = [];
  Object.entries(buckets).forEach(([k, list]) => {
    const b = parseInt(k, 10) || 0;
    out[b] = [];
    (list || []).forEach((c) => {
      const it = back.get(c.id);
      if (it && b === it.now.bucket && c.level === it.now.level) returning.push({ it, c });
      else out[b].push(c);
    });
  });
  returning
    .sort((a, b) => a.it.was.index - b.it.was.index)
    .forEach(({ it, c }) => {
      const { insertAfter: _drop, ...rest } = c;
      void _drop;
      const list = out[it.was.bucket] || (out[it.was.bucket] = []);
      list.splice(Math.min(it.was.index, list.length), 0, { ...rest, level: it.was.level, sectionNum: it.was.sectionNum, ...(it.was.insertAfter !== undefined ? { insertAfter: it.was.insertAfter } : {}) } as CustomSection);
    });
  Object.keys(out).forEach((k) => {
    if (!out[Number(k)].length && !buckets[Number(k)]?.length) delete out[Number(k)];
  });
  const left: MovedOnDelete = { ...record };
  go.forEach((k) => delete left[k]);
  return { customSections: out, ...(Object.keys(left).length ? { movedOnDelete: left } : {}) };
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
  const majors = ids.filter((id) => /^s\d+$/.test(id) && !so.hidden.includes(id));
  if (!opts.joinNext || !majors.length) return { customSections: buckets, sectionOverrides: next };
  // What this Delete took off the page, so restoring the major brings back only that.
  const took = e.hidden.filter((id) => !so.hidden.includes(id));
  const removedWith: RemovedWith = { ...(so.removedWith || {}) };
  majors.forEach((m) => {
    const n = m.slice(1);
    removedWith[m] = took.filter((id) => id === m || templateNumOfId(id, tpl.fixed).startsWith(n + '.'));
  });
  next = { ...next, removedWith };
  const j = joinNextChapter({ tpl, customSections: buckets, sectionOverrides: next });
  if (!j) return { customSections: buckets, sectionOverrides: next };
  buckets = j.customSections;
  next = { ...next, numbers: j.numbers, movedOnDelete: { ...(next.movedOnDelete || {}), ...j.moved } };
  return { customSections: buckets, sectionOverrides: next };
}

/** Restore removed sections, as the builder's Restore does: moves undone first, then each section back in place. */
export function restoreSectionsBookEdit(book: KeepsBook, ids: string[]): { customSections: Buckets; sectionOverrides: SectionOverrides; restored: string[] } {
  const { tpl, customSections, sectionOverrides: so } = book;
  const closure = restoreClosure(ids, so.hidden, tpl.fixed);
  const majorsBack = closure.filter((id) => /^s\d+$/.test(id));
  const reverted = revertMoves(customSections, so.movedOnDelete, majorsBack);
  const stay = stayRemovedOnRestore(tpl.fixed, so.hidden, ids, so.removedWith);
  const res = restoreRemoved(
    { fixed: tpl.fixed, customs: Object.values(reverted.customSections).flat(), numberOverrides: so.numbers || {}, parentTitles: tpl.parentHeadings },
    so.hidden,
    ids,
    so.removedAfter,
    so.removedUnder,
    stay
  );
  if (!res.restored.length) return { customSections, sectionOverrides: so, restored: [] };
  const e = restoredEdit({ numbers: so.numbers || {}, hidden: so.hidden }, res);
  // The reverted places are the starting point the pages follow from.
  const buckets = zipBuilderEdit(reverted.customSections, e, tpl.fixed);
  const base = withRemovedUnder(withRemovedAfter({ ...so, hidden: res.hidden, numbers: res.numberOverrides }, res.removedAfter), res.removedUnder);
  const { movedOnDelete: _m, removedWith: _w, ...rest } = base;
  void _m;
  void _w;
  const movedOnDelete = keepRecordsFor(reverted.movedOnDelete, res.hidden);
  const removedWith = keepRecordsFor(so.removedWith, res.hidden);
  return {
    customSections: buckets,
    sectionOverrides: { ...rest, ...(movedOnDelete ? { movedOnDelete } : {}), ...(removedWith ? { removedWith } : {}) } as SectionOverrides,
    restored: res.restored,
  };
}

/**
 * An explicit Save (never open, never AutoSave) of a book saved before this change that still prints a stand-in:
 * its sections move into the next chapter, as a Delete now does. Protected books are never changed. Null when
 * nothing changes.
 */
export function repairStandInsOnSave(documentNumber: string, book: KeepsBook): { customSections: Buckets; sectionOverrides: SectionOverrides } | null {
  if (isProtectedBook(documentNumber)) return null;
  const j = joinNextChapter(book);
  if (!j) return null;
  const so = book.sectionOverrides;
  return { customSections: j.customSections, sectionOverrides: { ...so, numbers: j.numbers, movedOnDelete: { ...(so.movedOnDelete || {}), ...j.moved } } };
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
