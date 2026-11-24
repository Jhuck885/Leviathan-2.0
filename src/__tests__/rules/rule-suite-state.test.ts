// @vitest-environment jsdom
// Opening a book never changes it, and typed edits survive save, reload and export, in every builder
// and book type (fixtures/rule-books.ts). RULES.md maps each rule id to its source.
import { beforeEach, describe, expect } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { builderEditState, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { persistOmDraftLocal } from '@/lib/om-builder-autosave';
import { persistableDraftFingerprint, type PersistableDraftSlice } from '@/lib/om-persist-baseline';
import { mediaMapForDraftSave, type MediaMap } from '@/lib/om-media';
import { persistableBodyFontSize } from '@/lib/om-body-typo';
import { emptySectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { RULE_CASES, RULE_KEYS, printHtml, ruleBook, templateFor, withAddedSections, overridesOf } from '../fixtures/rule-books';
import type { PrintBook } from '../fixtures/builder-print-cases';
import { ruleIt } from './rule-it';

const label = (key: string) => `${key} (${RULE_CASES[key].builder} / ${RULE_CASES[key].template})`;

type Opened = PersistableDraftSlice & { ctx: OmBuilderContext };

/** What the builder holds after opening a stored draft (applyDraftToState with real setters). */
function open(ctx: PrintBook['ctx'], draft: LoadedDraft): { state: Opened; baseline: PersistableDraftSlice } {
  const state = {} as Opened;
  const baseline = applyDraftToState(ctx as unknown as OmBuilderContext, JSON.parse(JSON.stringify(draft)) as LoadedDraft, {
    setFields: (v) => (state.fields = v),
    setMediaMap: (v) => (state.mediaMap = v),
    setCustomSections: (v) => (state.customSections = v),
    setCover: (v) => (state.cover = v),
    setRevisionRows: (v) => (state.revisionRows = v),
    setCtx: (v) => (state.ctx = v),
    setSectionOverrides: (v) => (state.sectionOverrides = v),
  });
  return { state, baseline };
}

/** The stored draft a saved book holds: what Save Draft sends, as JSON. */
function stored(book: PrintBook): LoadedDraft {
  return JSON.parse(
    JSON.stringify({
      fields: book.fields,
      customSections: book.customSections,
      sectionOverrides: book.sectionOverrides,
      mediaMap: mediaMapForDraftSave(book.mediaMap),
      cover: book.cover,
      revisionRows: book.revisionRows,
      ctx: book.ctx,
    })
  ) as LoadedDraft;
}

/** The ctx fields AutoSave compares (OmBuilder's AutoSave gate). */
const ctxPersist = (ctx: Record<string, unknown>) => ({
  documentNumber: ctx.documentNumber,
  projectType: ctx.projectType,
  docType: ctx.docType,
  wetTemplateId: ctx.wetTemplateId,
  psTemplateId: ctx.psTemplateId,
  wspTemplateId: ctx.wspTemplateId,
  blankDocument: ctx.blankDocument,
  ...(persistableBodyFontSize(ctx.bodyFontSize) ? { bodyFontSize: persistableBodyFontSize(ctx.bodyFontSize) } : {}),
});
const fingerprintOf = (s: Opened) => persistableDraftFingerprint({ ...s, ctxPersist: ctxPersist(s.ctx as unknown as Record<string, unknown>) });

const asBook = (base: PrintBook, s: Opened): PrintBook => ({
  ...base,
  ctx: { ...base.ctx, ...s.ctx } as PrintBook['ctx'],
  fields: s.fields,
  customSections: s.customSections,
  sectionOverrides: { ...emptySectionOverrides(), ...s.sectionOverrides } as SectionOverrides,
  mediaMap: s.mediaMap,
  cover: s.cover as PrintBook['cover'],
  revisionRows: s.revisionRows as PrintBook['revisionRows'],
});

/** A book with a section deleted: stored numbers and hidden ids as the Delete wrote them. */
function withDelete(book: PrintBook): PrintBook {
  const tpl = templateFor(book.ctx);
  const target = tpl.fixed.find(([, level]) => level === 2);
  if (!target) return book;
  const st = builderEditState(book.customSections as Record<number, CustomSection[]>, overridesOf(book));
  const e = hideSectionsEdit(tpl, st, [target[0]]);
  return {
    ...book,
    customSections: zipBuilderEdit(book.customSections as Record<number, CustomSection[]>, e, tpl.fixed),
    sectionOverrides: { ...overridesOf(book), numbers: e.numbers, hidden: e.hidden },
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

/** Index (TOC-variant) tables per section: what an open must never add or drop. */
/** JSON with object keys sorted, so key order does not count as a change. */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

function indexTables(media: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  Object.entries((media || {}) as Record<string, { tables?: { variant?: string }[] }>).forEach(([k, m]) => {
    const n = (m?.tables || []).filter((t) => t?.variant === 'toc').length;
    if (n) out[k] = n;
  });
  return out;
}

function indexDiff(before: Record<string, number>, after: Record<string, number>): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((k) => (before[k] || 0) !== (after[k] || 0))
    .sort()
    .map((k) => `${k}: ${before[k] || 0} -> ${after[k] || 0}`);
}

describe('R6 opening a book never changes its numbers or content', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R6', key, label(key), async ({ verdict }) => {
      const typed = withAddedSections(withDelete(await ruleBook(key)), [
        { major: 1, contextNum: '1', level: 2, title: 'Opened Added', content: 'Opened added text.' },
      ]);
      // The book as the builder first saves it (a fixture is built in memory, not through an open), then reopened.
      const first = stored(typed).mediaMap as Record<string, unknown>;
      const saved = open(typed.ctx, stored(typed)).state;
      // Opening a book with stored media never adds an empty media entry (a book with none is seeded
      // as a new one). A Written Spec book keeps its stored media byte for byte.
      if (Object.keys(first).length) {
        const added = Object.keys(saved.mediaMap).filter((k) => !(k in first));
        const empty = (m: unknown) => Object.values(m as object).every((v) => !Array.isArray(v) || v.length === 0);
        expect(added.filter((k) => empty(saved.mediaMap[k])), 'empty media entries added on open').toEqual([]);
        if (typed.ctx.docType === 'WSP') {
          expect(added, 'media keys added on open').toEqual([]);
          expect(canon(mediaMapForDraftSave(saved.mediaMap)), 'stored media on open').toBe(canon(first));
        }
      }
      const draft = JSON.parse(JSON.stringify({ ...stored(typed), ...saved, ctx: saved.ctx })) as LoadedDraft;
      const savedBook = asBook(typed, saved);
      const before = JSON.stringify(draft);
      const { state, baseline } = open(typed.ctx, draft);
      expect(JSON.stringify(draft)).toBe(before);
      expect(state.sectionOverrides.numbers || {}).toEqual(draft.sectionOverrides ? (draft.sectionOverrides as SectionOverrides).numbers || {} : {});
      expect(state.sectionOverrides.hidden || []).toEqual((draft.sectionOverrides as SectionOverrides).hidden || []);
      const now = fingerprintOf(state);
      expect(now).toBe(persistableDraftFingerprint(baseline));
      const reopened = JSON.parse(JSON.stringify({ ...draft, ...state, ctx: state.ctx })) as LoadedDraft;
      const again = open(typed.ctx, reopened);
      verdict(
        {
          addedOnOpen: indexDiff(indexTables(draft.mediaMap), indexTables(state.mediaMap)),
          addedOnReopen: indexDiff(indexTables(state.mediaMap), indexTables(again.state.mediaMap)),
          printUnchanged: printHtml(asBook(typed, state)) === printHtml(savedBook),
        },
        { addedOnOpen: [], addedOnReopen: [], printUnchanged: true }
      );
      if (indexDiff(indexTables(state.mediaMap), indexTables(again.state.mediaMap)).length === 0) {
        expect(fingerprintOf(again.state)).toBe(now);
      }
    });
  }
});

describe('R6 an older Written Spec book that stores its attachment index under the outline gap (s7)', () => {
  for (const key of ['wsp-ps-endurance', 'wsp-ps-blank', 'wsp-trt-blank', 'wsp-trt-default']) {
    ruleIt('R6-gap-index', key, `${label(key)}: opening leaves the stored s7 index alone and prints it once`, async () => {
      const book = await ruleBook(key);
      const media = mediaMapForDraftSave(book.mediaMap) as Record<string, { tables?: { variant?: string }[] }>;
      // A new book moves the outline gap's stock index onto Hardware (s8), after s8's own index; an
      // older book still has it under s7.
      const s8 = media.s8.tables || [];
      const gapIndex = s8.filter((t) => t.variant === 'toc').slice(-1);
      expect(s8.filter((t) => t.variant === 'toc').length, 'Hardware holds its own index and the gap index').toBe(2);
      const older = JSON.parse(
        JSON.stringify({
          ...stored(book),
          mediaMap: mediaMapForDraftSave({ ...media, s7: { ...(media.s7 || { images: [] }), tables: gapIndex }, s8: { ...media.s8, tables: s8.filter((t) => t !== gapIndex[0]) } } as unknown as MediaMap),
        })
      ) as LoadedDraft;
      const before = canon(older.mediaMap);
      const { state } = open(book.ctx, older);
      expect(canon(mediaMapForDraftSave(state.mediaMap)), 'stored bytes on open').toBe(before);
      expect(indexDiff(indexTables(older.mediaMap), indexTables(state.mediaMap))).toEqual([]);
      const again = open(book.ctx, JSON.parse(JSON.stringify({ ...older, ...state, ctx: state.ctx })) as LoadedDraft);
      expect(canon(mediaMapForDraftSave(again.state.mediaMap)), 'stored bytes on reopen').toBe(before);
      // Print reads the gap-key index onto Hardware: the opened older book prints as the new layout does.
      expect(printHtml(asBook(book, state))).toBe(printHtml(book));
    });
  }
});

describe('R14 no lost edits: typed content survives save, reload and export', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R14', key, label(key), async () => {
      const base = await ruleBook(key);
      const field = Object.keys(base.fields).find((k) => /^s\d/.test(k)) || 's1';
      const typed = withAddedSections(
        {
          ...base,
          fields: { ...base.fields, [field]: 'TYPED-BODY-7731 kept after reload' },
          cover: { ...base.cover, projectTitle: 'TYPED-COVER-7731' } as PrintBook['cover'],
        },
        [{ major: 1, contextNum: '1', level: 2, title: 'TYPED-TITLE-7731', content: 'TYPED-ADDED-7731 body' }]
      );
      const doc = String(typed.ctx.documentNumber || 'rule-suite');
      persistOmDraftLocal({
        documentNumber: doc,
        ctx: typed.ctx as unknown as Record<string, unknown>,
        fields: typed.fields,
        customSections: typed.customSections,
        mediaMap: typed.mediaMap,
        cover: typed.cover,
        revisionRows: typed.revisionRows,
        sectionOverrides: typed.sectionOverrides,
        status: 'draft',
        savedAt: '2026-11-24T19:00:00.000Z',
      });
      const local = JSON.parse(localStorage.getItem('mci_om_draft_' + doc) || 'null') as LoadedDraft;
      expect(local).toBeTruthy();
      const fromServer = open(typed.ctx, stored(typed)).state;
      const fromLocal = JSON.stringify(open(typed.ctx, local).state);
      for (const w of ['TYPED-BODY-7731', 'TYPED-TITLE-7731', 'TYPED-ADDED-7731', 'TYPED-COVER-7731']) expect(fromLocal).toContain(w);
      const html = printHtml(asBook(typed, fromServer));
      for (const w of ['TYPED-BODY-7731', 'TYPED-TITLE-7731', 'TYPED-ADDED-7731', 'TYPED-COVER-7731']) expect(html).toContain(w);
    });
    ruleIt('R14-title-only', key, `${label(key)}: an added section with only a typed title survives reload`, async () => {
      const base = await ruleBook(key);
      const typed = withAddedSections(base, [{ major: 1, contextNum: '1', level: 2, title: 'TITLE-ONLY-7731', content: '' }]);
      const { state } = open(typed.ctx, stored(typed));
      const titles = Object.values(state.customSections || {}).flat().map((c) => c.title);
      expect(titles).toContain('TITLE-ONLY-7731');
    });
  }
});
