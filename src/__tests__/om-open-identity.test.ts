/**
 * A book's saved payload (identity, fields, customSections, overrides, mediaMap) comes from the
 * server copy on open, for every builder: never from the browser's shared last-opened context
 * ('mci_om_context'), a held copy, or open-time filling. A held or browser copy is never applied
 * automatically. A save with no edits writes the stored payload back unchanged; an explicit edit
 * still wins. A save that would change identity without the token is refused (409), and the writers
 * that move a context onto another number never carry another book's identity.
 *
 * Real shapes: minimal same-shape fixtures (fixtures/open-identity, no book text) of a PS go-by book
 * with no division in its number, the WET plh-goby master, a WET book printing Table 5-1 and the
 * 9999997 test book. Opening each under another division's stale context prints byte-identical HTML
 * to a clean open, with the expected heading-to-body map.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contextAfterLoad, readBootContext } from '@/lib/om-open-context';
import { applyDraftToState, normalizeContext, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { localCopyWins, resolveDraftForLoad, type DraftLike } from '@/lib/om-draft-merge';
import { decideLocalCopy, payloadEquals, reconcileSavePayload, type LocalCopyDecision, storedPayloadFromDraft, type OpenedSaveSlice } from '@/lib/om-save-payload';
import {
  assertSameBookIdentity,
  BookIdentityError,
  bookIdentity,
  contextForNumber,
  identitySignature,
  localCopyIdentityDiffers,
  sameBookIdentity,
} from '@/lib/om-book-identity';
import { heldCopyNotice, readHeldCopy, readHeldCopyRaw, setAsideLocalCopy } from '@/lib/om-local-book-cache';
import { applyHeldCopyToEditor, draftFromHeldCopy, heldCopyOffersKeep } from '@/lib/om-held-keep';
import { selectOmTemplate } from '@/lib/om-template-select';
import { getOmTemplate } from '@/lib/om-template';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { defaultRevisionRows } from '@/lib/om-front-matter';
import { PRINT_CASES } from './fixtures/builder-print-cases';

type Ctx = Record<string, unknown>;
type Book = { documentNumber: string; ctx: Ctx; fields: Record<string, string>; customSections?: unknown; mediaMap?: DraftLike['mediaMap']; cover?: Record<string, unknown>; revisionRows?: unknown[]; createdAt?: string; updatedAt?: string };

function memStore(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    map: m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

const fixture = (name: string): Book =>
  JSON.parse(readFileSync(new URL(`./fixtures/open-identity/${name}`, import.meta.url), 'utf8'));

const docOf = (b: Book) => b.documentNumber;

/**
 * The builder's open (OmBuilder boot) over the shared functions it uses: the boot context, the local
 * copy check, the load merge, the identity from the server copy, then the paint into state.
 */
function openAsBuilderDoes(server: Book | null, opts: { store?: ReturnType<typeof memStore>; local?: Book | null; doc?: string } = {}) {
  const store = opts.store ?? memStore();
  const doc = opts.doc ?? (server ? docOf(server) : '');
  const boot = readBootContext(doc, store)!;
  const openedCtx = boot.ctx as Ctx;
  let parsed = normalizeContext(openedCtx)!;
  let local: Book | null = opts.local ?? null;
  let setAside: 'kept' | 'failed' | false = false;
  let decision: LocalCopyDecision = 'open-saved';
  if (server && local) {
    decision = decideLocalCopy(server, local, doc);
    if (decision !== 'open-saved') {
      const outcome = setAsideLocalCopy(store, doc);
      setAside = outcome ? outcome.stored : false;
      local = null;
    }
  }
  const draft = resolveDraftForLoad(
    server ? { ...server, savedAt: server.updatedAt } : null,
    local ? { ...local, savedAt: local.updatedAt } : null
  ) as LoadedDraft | null;
  const next = normalizeContext(contextAfterLoad(openedCtx, draft?.ctx, server?.ctx));
  if (next) parsed = next;
  const out: { fields?: Record<string, string>; ctx?: OmBuilderContext; state?: Record<string, unknown> } = {};
  const state: Record<string, unknown> = {};
  applyDraftToState(parsed, draft ? ({ ...draft, sectionOverrides: (draft.ctx as Ctx | undefined)?.sectionOverrides } as LoadedDraft) : null, {
    setFields: (v) => (state.fields = v),
    setMediaMap: (v) => (state.mediaMap = v),
    setCustomSections: (v) => (state.customSections = v),
    setCover: (v) => (state.cover = v),
    setRevisionRows: (v) => (state.revisionRows = v),
    setCtx: (v) => (state.ctx = v),
    setSectionOverrides: (v) => (state.sectionOverrides = v),
  });
  out.ctx = state.ctx as OmBuilderContext;
  out.fields = state.fields as Record<string, string>;
  out.state = state;
  return { ...out, setAside, decision, store, createdAt: draft?.createdAt };
}


/** What a save with the opened state (or an edited current state) would write for the stored book. */
function saveAfterOpen(
  server: Book,
  opened: ReturnType<typeof openAsBuilderDoes>,
  currentState?: Record<string, unknown>
): ReturnType<typeof reconcileSavePayload> {
  const st = (currentState ?? opened.state) as Record<string, unknown>;
  const ctx = (st.ctx ?? opened.ctx) as Record<string, unknown>;
  const slice: OpenedSaveSlice = {
    fields: (st.fields ?? {}) as Record<string, string>,
    customSections: (st.customSections ?? {}) as OpenedSaveSlice['customSections'],
    sectionOverrides: (st.sectionOverrides ?? {}) as OpenedSaveSlice['sectionOverrides'],
    cover: st.cover,
    revisionRows: (st.revisionRows ?? []) as unknown[],
    mediaMap: (st.mediaMap ?? {}) as OpenedSaveSlice['mediaMap'],
    ctxPersist: {
      documentNumber: ctx.documentNumber,
      projectType: ctx.projectType,
      docType: ctx.docType,
      wetTemplateId: ctx.wetTemplateId,
      psTemplateId: ctx.psTemplateId,
      wspTemplateId: ctx.wspTemplateId,
      blankDocument: ctx.blankDocument,
    },
    ctx,
  };
  const openedSlice: OpenedSaveSlice = {
    fields: (opened.fields ?? {}) as Record<string, string>,
    customSections: ((opened.state as Record<string, unknown>).customSections ?? {}) as OpenedSaveSlice['customSections'],
    sectionOverrides: ((opened.state as Record<string, unknown>).sectionOverrides ?? {}) as OpenedSaveSlice['sectionOverrides'],
    cover: (opened.state as Record<string, unknown>).cover,
    revisionRows: ((opened.state as Record<string, unknown>).revisionRows ?? []) as unknown[],
    mediaMap: ((opened.state as Record<string, unknown>).mediaMap ?? {}) as OpenedSaveSlice['mediaMap'],
    ctxPersist: {
      documentNumber: (opened.ctx as unknown as Record<string, unknown>).documentNumber,
      projectType: (opened.ctx as unknown as Record<string, unknown>).projectType,
      docType: (opened.ctx as unknown as Record<string, unknown>).docType,
      wetTemplateId: (opened.ctx as unknown as Record<string, unknown>).wetTemplateId,
      psTemplateId: (opened.ctx as unknown as Record<string, unknown>).psTemplateId,
      wspTemplateId: (opened.ctx as unknown as Record<string, unknown>).wspTemplateId,
      blankDocument: (opened.ctx as unknown as Record<string, unknown>).blankDocument,
    },
    ctx: opened.ctx as unknown as Record<string, unknown>,
  };
  return reconcileSavePayload({ stored: storedPayloadFromDraft(server), opened: openedSlice, current: slice });
}

/** The print HTML of an opened state (OmBuilder buildPreviewHTML, as open-render renders it). */
function printOf(opened: ReturnType<typeof openAsBuilderDoes>): string {
  const st = opened.state as Record<string, never>;
  const ctx = opened.ctx!;
  const tpl = getOmTemplate(ctx.projectType, {
    wetTemplateId: ctx.wetTemplateId,
    psTemplateId: ctx.psTemplateId,
    blankDocument: ctx.blankDocument,
    docType: ctx.docType,
    documentNumber: ctx.documentNumber,
    wspTemplateId: ctx.wspTemplateId,
  });
  const rows = st.revisionRows as unknown[];
  return buildOmDocumentHtml({
    ctx: ctx as never,
    cover: st.cover,
    revisionRows: rows.length ? (rows as never) : defaultRevisionRows(ctx, opened.createdAt),
    fields: st.fields,
    fixed: tpl.fixed,
    customSections: st.customSections,
    mediaMap: st.mediaMap,
    sectionOverrides: st.sectionOverrides,
  });
}

/** Printed headings in order, each with the start of the text under it. */
function headingMap(html: string): { heading: string; body: string }[] {
  const re = /<h([1-4])([^>]*)>([\s\S]*?)<\/h\1>/gi;
  const hits: { i: number; end: number; t: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const t = m[3].replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
    if (/om-(major|sub)-heading/.test(m[2]) || /^Section\s/i.test(t)) hits.push({ i: m.index, end: re.lastIndex, t: t.replace(/^Section\s+/i, '') });
  }
  return hits.map((h, k) => ({
    heading: h.t,
    body: html
      .slice(h.end, k + 1 < hits.length ? hits[k + 1].i : h.end + 4000)
      .replace(/<style[\s\S]*?<\/style>/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z#0-9]+;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200),
  }));
}

/** Another division's context (the WET master's or a PS go-by book's) written under `doc`. */
function foreignCtx(identityOf: Ctx, doc: string): Ctx {
  const div = bookIdentity(identityOf, doc).projectType;
  const other = div === 'TRT'
    ? { projectType: 'PS', psTemplateId: 'ps-housing-unit', docType: 'OMM' }
    : { projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM' };
  return {
    client: '', description: '', revision: '', revisionLabel: '', projectNumber: '', docTypeName: 'O&M Manual',
    blankDocument: false, ...other, documentNumber: doc, num: doc,
  };
}

/** A template id another book of the same division could carry (numbered books lock the division by number). */
function sameDivisionOther(identityOf: Ctx, doc: string): Ctx {
  const id = bookIdentity(identityOf, doc);
  const tpl = id.projectType === 'TRT'
    ? { wetTemplateId: id.wetTemplateId === 'plh-goby' ? 'mmf-filter-maint' : 'plh-goby' }
    : id.projectType === 'CP'
      ? { psTemplateId: id.psTemplateId === 'blank' ? 'cp-vms-omm' : 'blank', blankDocument: id.psTemplateId !== 'blank' }
      : { psTemplateId: id.psTemplateId === 'ps-wtp' ? 'ps-housing-unit' : 'ps-wtp' };
  return { projectType: id.projectType, docType: id.docType, ...tpl, documentNumber: doc, num: doc };
}

/**
 * Contexts another book could have left under `doc`: another division's, another template of the
 * same division, blank and WSP variants. Numbered books lock their division (and some their kind) by
 * the number, so only those whose identity really differs from the server copy's are returned.
 */
function otherIdentities(server: Ctx, doc: string): Ctx[] {
  const cands = [
    foreignCtx(server, doc),
    sameDivisionOther(server, doc),
    { ...foreignCtx(server, doc), projectType: '', wetTemplateId: 'plh-goby' },
    { projectType: bookIdentity(server, doc).projectType, psTemplateId: 'blank', wetTemplateId: 'blank', blankDocument: true, documentNumber: doc, num: doc },
    { projectType: bookIdentity(server, doc).projectType, docType: 'WSP', wspTemplateId: 'wsp-blank', documentNumber: doc, num: doc },
    { projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM', documentNumber: doc, num: doc },
    { projectType: bookIdentity(server, doc).projectType, wspTemplateId: 'wsp-trt-blank', documentNumber: doc, num: doc },
    // A saved user template of the same division (the only other outline some numbers allow).
    { projectType: bookIdentity(server, doc).projectType, psTemplateId: 'user:9999997-a', wetTemplateId: 'user:9999997-a', wspTemplateId: 'user:9999997-a', documentNumber: doc, num: doc },
  ];
  const seen = new Set<string>([identitySignature(bookIdentity(server, doc))]);
  return cands.filter((c) => {
    const sig = identitySignature(bookIdentity(c, doc));
    if (seen.has(sig)) return false;
    seen.add(sig);
    return true;
  });
}

/** A stock-seeded server copy of a print case: what a saved book of that builder holds. */
function serverBookFor(key: string): Book {
  const c = PRINT_CASES[key];
  const doc = String(c.ctx.documentNumber);
  return {
    documentNumber: doc,
    ctx: { ...c.ctx, sectionOverrides: { hidden: [], titles: {}, numbers: {} } },
    fields: { s1: 'Saved body s1', s1_1: 'Saved body s1_1' },
    customSections: {},
    mediaMap: {},
    cover: { documentNumber: doc, projectTitle: 'Saved' },
    revisionRows: [],
    createdAt: '2026-11-01T12:00:00.000Z',
    updatedAt: '2026-12-01T16:00:00.000Z',
  };
}

const BUILDERS = Object.keys(PRINT_CASES);

describe('every builder: identity on open is the server copy\'s', () => {
  it('every builder case has a context of another identity to test with, except books whose number fixes it', () => {
    const fixed = BUILDERS.filter((k) => otherIdentities(serverBookFor(k).ctx, docOf(serverBookFor(k))).length === 0);
    // A stored PS template id selects the PS skeleton on any number, so a foreign PS context
    // is a different identity even on an ENG or PCN number. The saved book itself is unchanged.
    expect(fixed).toEqual([]);
  });

  it.each(BUILDERS)('%s: a stale shared context of another identity does not change it', (key) => {
    const server = serverBookFor(key);
    const doc = docOf(server);
    const clean = openAsBuilderDoes(server);
    const stales = [...otherIdentities(server.ctx, doc), foreignCtx(server.ctx, doc)];
    for (const stale of stales) {
      const store = memStore({ mci_om_context: JSON.stringify(stale) });
      const opened = openAsBuilderDoes(server, { store });
      expect(identitySignature(bookIdentity(opened.ctx as never, doc))).toBe(identitySignature(bookIdentity(server.ctx, doc)));
      expect(opened.fields).toEqual(clean.fields);
      // The saved book opens: nothing of the shared context is used, even when its number matches.
      expect(opened.ctx).toEqual(clean.ctx);
      expect(printOf(opened)).toBe(printOf(clean));
      // Opening writes nothing: the shared context is only read here.
      expect(store.map.get('mci_om_context')).toBe(JSON.stringify(stale));
    }
  });

  it.each(BUILDERS)('%s: a newer local copy made under another identity never wins and is put aside', (key) => {
    const server = serverBookFor(key);
    const doc = docOf(server);
    for (const other of otherIdentities(server.ctx, doc)) {
      const local: Book = { ...server, ctx: other, fields: { s1: 'Foreign stock text' }, updatedAt: '2026-12-01T17:00:00.000Z' };
      expect(localCopyWins(server, local)).toBe(false);
      expect(resolveDraftForLoad(server, local)).toBe(server);
      const store = memStore({ ['mci_om_draft_' + doc]: JSON.stringify(local), ['mci_om_owed_server_save_' + doc]: '1' });
      const opened = openAsBuilderDoes(server, { store, local });
      expect(opened.setAside).toBe('kept');
      expect(opened.fields?.s1).toBe('Saved body s1');
      expect(store.getItem('mci_om_draft_' + doc)).toBeNull();
      expect(store.getItem('mci_om_owed_server_save_' + doc)).toBeNull();
      expect(JSON.parse(readHeldCopy(store.getItem, doc)!.keys['mci_om_draft_']).fields.s1).toBe('Foreign stock text');
      expect(heldCopyNotice(store, doc)).toBe('kept');
      expect(heldCopyNotice(store, doc)).toBe('kept');
      // Only an explicit change (a Blank Doc not saved yet) lets another identity win.
      expect(localCopyWins(server, local, 0, { identityChange: true })).toBe(true);
    }
    // A newer same-identity local copy is never applied automatically.
    const sameLocal: Book = { ...server, fields: { s1: 'Newer edit' }, updatedAt: '2026-12-01T17:00:00.000Z' };
    expect(localCopyWins(server, sameLocal)).toBe(false);
    expect(resolveDraftForLoad(server, sameLocal)).toBe(server);
  });

  it.each(BUILDERS)('%s: the save guard refuses an identity change without the token; a normal save passes', (key) => {
    const server = serverBookFor(key);
    const doc = docOf(server);
    for (const stale of [null, ...otherIdentities(server.ctx, doc)]) {
      // What the builder saves back after an open (clean or under a stale context) keeps the identity: never a 409.
      const opened = openAsBuilderDoes(server, { store: memStore(stale ? { mci_om_context: JSON.stringify(stale) } : {}) });
      expect(() => assertSameBookIdentity(doc, server.ctx, opened.ctx as never)).not.toThrow();
    }
    for (const changed of otherIdentities(server.ctx, doc)) {
      expect(() => assertSameBookIdentity(doc, server.ctx, changed)).toThrow(BookIdentityError);
      expect(() => assertSameBookIdentity(doc, server.ctx, changed, 'some other identity')).toThrow(BookIdentityError);
      expect(() => assertSameBookIdentity(doc, server.ctx, changed, identitySignature(bookIdentity(server.ctx, doc)))).not.toThrow();
    }
  });

  it.each(BUILDERS)('%s: rename, copy and new-revision writers take identity from the server row for the target', (key) => {
    const server = serverBookFor(key);
    const to = docOf(server);
    const otherBook = { ...foreignCtx(server.ctx, 'UNNUMBERED-otherbook0000000000001'), client: 'Other client' };
    // The server's reply names the identity: it wins over a stored context of another book.
    const fromServer = contextForNumber({ to, from: 'UNNUMBERED-source0000000000000001', stored: otherBook, target: server.ctx });
    expect(sameBookIdentity(fromServer, server.ctx, to)).toBe(true);
    expect(fromServer.client).not.toBe('Other client');
    // A sparse reply (number edit) with another book last opened: nothing of that book moves over.
    const sparse = contextForNumber({ to, from: 'UNNUMBERED-source0000000000000001', stored: otherBook, target: { client: 'Kept' } });
    for (const k of ['projectType', 'psTemplateId', 'wetTemplateId', 'wspTemplateId', 'blankDocument']) expect(sparse[k]).toBeUndefined();
    expect(sparse.client).toBe('Kept');
    // The same book moved: its own identity moves with it.
    const own = contextForNumber({ to, from: 'OLD-NUMBER', stored: { ...server.ctx, documentNumber: 'OLD-NUMBER' }, target: {} });
    expect(sameBookIdentity(own, server.ctx, to)).toBe(true);
  });
});

describe('real print shapes: stale context of another division prints the same book', () => {
  const SHAPES: { name: string; check: (map: { heading: string; body: string }[], html: string, book: Book) => void }[] = [
    {
      // The book that printed WET titles and stock text: PS go-by, no division in its number.
      name: 'ps-no-division-shape.json',
      check: (map, html, book) => {
        // 1.4.3 printed "Coupling Guards Precautions" under WET: here the PS title and its own body.
        expect(at(map, /^1\.4\.3\s/)?.heading).toBe('1.4.3 Operation');
        expect(at(map, /^1\.4\.3\s/)?.body.startsWith(book.fields.s1_3_3)).toBe(true);
        // 8.0 is the PS s6 chapter holding only its attachment index; no 6.1 / 6.2 stock bodies under it.
        const eight = map.findIndex((h) => /^8\.0\s/.test(h.heading));
        expect(map[eight]?.heading).toBe('8.0 Pumps and Motors');
        expect(map[eight].body.startsWith('Cell 1.1 Cell 1.2')).toBe(true);
        expect(map[eight + 1]?.heading).toBe('9.0 Mechanical Components');
        expect(map.find((h) => /^6\.1\s/.test(h.heading))?.heading).toBe('6.1 Winterizing the Pump Station');
        expect(map.some((h) => /^6\.2\s/.test(h.heading))).toBe(false);
        expect(html).not.toContain('Coupling Guards Precautions');
        expect(html).not.toContain('Troubleshooting Guide');
      },
    },
    {
      // The WET plh-goby master: WET titles (Chemical Safety is a WET-only section).
      name: 'wet-master-shape.json',
      check: (map, _html, book) => {
        expect(at(map, /^1\.3\.1\s/)?.heading).toBe('1.3.1 Chemical Safety');
        expect(at(map, /^1\.3\.1\s/)?.body.startsWith(book.fields.s1_3_7)).toBe(true);
      },
    },
    {
      // A WET plh-goby book whose register template column says ro-template: its saved ctx decides.
      name: 'trt-table-5-1-shape.json',
      check: (map, html) => {
        expect(at(map, /^5\.0\s/)?.heading).toBe('5.0 Custom 5');
        expect(at(map, /^5\.1\s/)?.body).toMatch(/^Table 5-2 – Fixture table/);
        // Its "Table 5-1" sits in s5_3 under the hidden WET s5 and does not print, as on main.
        expect(html).not.toContain('Table 5-1');
      },
    },
    {
      name: 'ps-9999997-shape.json',
      check: (map, html, book) => {
        expect(at(map, /^1\.3\.3\s/)?.heading).toBe('1.3.3 Operation');
        expect(at(map, /^1\.3\.3\s/)?.body.startsWith(book.fields.s1_3_3)).toBe(true);
        expect(at(map, /^5\.1\s/)?.body).toMatch(/^Body s5-1 Table 5-1 – Fixture table/);
        expect(html).toContain('Table 5-1');
      },
    },
  ];
  function at(map: { heading: string; body: string }[], re: RegExp) {
    return map.find((h) => re.test(h.heading));
  }

  it.each(SHAPES.map((s) => [s.name, s] as const))('%s', (_name, shape) => {
    const book = fixture(shape.name);
    const doc = docOf(book);
    const clean = openAsBuilderDoes(book);
    const cleanHtml = printOf(clean);
    const map = headingMap(cleanHtml);
    expect(map.length).toBeGreaterThan(3);
    shape.check(map, cleanHtml, book);
    // The same book under another division's stale shared context and a newer foreign local copy.
    // Another division where the number allows it, else another template of the same division.
    const stale = otherIdentities(book.ctx, doc)[0];
    expect(stale).toBeDefined();
    const local: Book = { ...book, ctx: stale, fields: { s1: 'Foreign stock text' }, updatedAt: '2026-12-02T00:00:00.000Z' };
    const store = memStore({ mci_om_context: JSON.stringify(stale), ['mci_om_draft_' + doc]: JSON.stringify(local) });
    const opened = openAsBuilderDoes(book, { store, local });
    expect(opened.setAside).toBe('kept');
    expect(printOf(opened)).toBe(cleanHtml);
    expect(sameBookIdentity(opened.ctx as never, book.ctx, doc)).toBe(true);
  });

  it('the PS book with no division in its number: the stale WET context of the WET master no longer opens it as WET', () => {
    const book = fixture('ps-no-division-shape.json');
    const doc = docOf(book);
    const staleWet = {
      client: '', docType: 'OMM', revision: '', description: '', docTypeName: 'O&M Manual', projectType: 'TRT',
      blankDocument: false, projectNumber: '', revisionLabel: '', wetTemplateId: 'plh-goby', documentNumber: doc, num: doc,
    };
    const opened = openAsBuilderDoes(book, { store: memStore({ mci_om_context: JSON.stringify(staleWet) }) });
    expect(opened.ctx?.projectType).toBe('PS');
    expect(opened.ctx?.psTemplateId).toBe('ps-go-by');
    expect(opened.ctx?.wetTemplateId).toBeUndefined();
    const tpl = selectOmTemplate(opened.ctx!.projectType, opened.ctx as never);
    expect(tpl.fixed.find(([id]) => id === 's1_3_3')?.[3]).toBe('Operation');
    // No WET stock text is filled in and no PS text dropped (what AutoSave would then have written).
    expect(opened.fields).toEqual(openAsBuilderDoes(book).fields);
    expect(opened.fields?.s6_1).toBeUndefined();
    // Saving that state back keeps the book's identity.
    expect(() => assertSameBookIdentity(doc, book.ctx, opened.ctx as never)).not.toThrow();
    expect(() => assertSameBookIdentity(doc, book.ctx, staleWet)).toThrow(BookIdentityError);
  });

  it('a book the server does not have yet keeps the identity it was launched with', () => {
    const doc = 'UNNUMBERED-newbookfixture000000001';
    const launched = { projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM', documentNumber: doc, num: doc, launchedHere: true };
    const opened = openAsBuilderDoes(null, { store: memStore({ mci_om_context: JSON.stringify(launched) }), doc });
    expect(opened.ctx?.projectType).toBe('TRT');
    expect(opened.ctx?.wetTemplateId).toBe('plh-goby');
  });
});

describe('a numbered book: a local copy whose raw ctx is another division', () => {
  it('does not win, even when the number locks it to the same identity (so a save would not 409)', () => {
    const server = serverBookFor('ps-go-by');
    const doc = docOf(server);
    // Raw WET context on a PS number: lockSession reads the division from the number, so the locked
    // identity matches the saved PS book. The fields are still WET stock text.
    const stale = { projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM', documentNumber: doc, num: doc };
    expect(identitySignature(bookIdentity(stale, doc))).toBe(identitySignature(bookIdentity(server.ctx, doc)));
    expect(sameBookIdentity(server.ctx, stale, doc)).toBe(true);
    expect(() => assertSameBookIdentity(doc, server.ctx, stale)).not.toThrow();
    const local: Book = {
      ...server,
      ctx: stale,
      fields: { s1: 'WET stock text', s6_1: 'Winterizing' },
      updatedAt: '2026-12-02T00:00:00.000Z',
    };
    expect(localCopyIdentityDiffers(server.ctx, local.ctx, doc)).toBe(true);
    expect(localCopyWins(server, local)).toBe(false);
    expect(resolveDraftForLoad(server, local)).toBe(server);
    const store = memStore({
      mci_om_context: JSON.stringify(stale),
      ['mci_om_draft_' + doc]: JSON.stringify(local),
    });
    const opened = openAsBuilderDoes(server, { store, local });
    expect(opened.setAside).toBe('kept');
    // The saved PS text opened, not the WET stock from the local copy (empty slots may still fill with this template's stock).
    expect(opened.fields?.s1).toBe('Saved body s1');
    expect(opened.fields?.s6_1 ?? '').not.toBe('Winterizing');
    expect(JSON.parse(readHeldCopy(store.getItem, doc)!.keys['mci_om_draft_']).fields.s1).toBe('WET stock text');
  });

  // The same book, the same template identity, newer unsaved work in this browser (the server ctx may
  // name only the division while the browser copy has the template id the builder filled in).
  const sameBookNewer = () => {
    const server = serverBookFor('trt-plh-goby');
    const doc = docOf(server);
    const serverCtx = { documentNumber: doc, projectType: 'TRT' };
    const localCtx = { documentNumber: doc, num: doc, projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM' };
    expect(sameBookIdentity(serverCtx, localCtx, doc)).toBe(true);
    expect(localCopyIdentityDiffers(serverCtx, localCtx, doc)).toBe(false);
    const local: Book = { ...server, ctx: localCtx, fields: { s1: 'A held edit' }, updatedAt: '2026-12-02T00:00:00.000Z' };
    const stored: Book = { ...server, ctx: serverCtx, fields: { s1: 'older server copy' }, updatedAt: '2026-01-01T00:00:00.000Z' };
    return { doc, local, stored };
  };

  it('a newer copy of the same book, same template, is offered back and not lost; the saved book opens and nothing is applied', () => {
    const { doc, local, stored } = sameBookNewer();
    expect(localCopyWins(stored, local)).toBe(false);
    expect(resolveDraftForLoad(stored, local)).toBe(stored);
    expect(decideLocalCopy(stored, local, doc)).toBe('newer-same-template');
    const store = memStore({ ['mci_om_draft_' + doc]: JSON.stringify(local) });
    const opened = openAsBuilderDoes(stored, { store, local });
    expect(opened.decision).toBe('newer-same-template');
    expect(opened.setAside).toBe('kept');
    expect(opened.fields?.s1).toBe('older server copy');
    // Not lost: the held copy has the edit, the notice mark stays, and it is offered as Keep my version.
    const held = readHeldCopyRaw(store.getItem, doc);
    expect(JSON.parse(readHeldCopy(store.getItem, doc)!.keys['mci_om_draft_']).fields.s1).toBe('A held edit');
    expect(heldCopyNotice(store, doc)).toBe('kept');
    expect(heldCopyOffersKeep(stored, held, doc)).toBe(true);
  });

  it('Keep my version loads the copy into the editor as unsaved edits; the save writes exactly those edits and nothing else', () => {
    const { doc, local, stored } = sameBookNewer();
    const store = memStore({ ['mci_om_draft_' + doc]: JSON.stringify(local) });
    const opened = openAsBuilderDoes(stored, { store, local });
    const draft = draftFromHeldCopy(readHeldCopyRaw(store.getItem, doc)!, doc)!;
    expect(draft.fields?.s1).toBe('A held edit');
    // What the Keep handler does: the same paint as an open, over the page's own context.
    const kept: Record<string, unknown> = {};
    applyHeldCopyToEditor(opened.ctx as OmBuilderContext, draft, (opened.state as Record<string, unknown>).mediaMap as DraftLike['mediaMap'], {
      setFields: (v) => (kept.fields = v),
      setMediaMap: (v) => (kept.mediaMap = v),
      setCustomSections: (v) => (kept.customSections = v),
      setCover: (v) => (kept.cover = v),
      setRevisionRows: (v) => (kept.revisionRows = v),
      setCtx: (v) => (kept.ctx = v),
      setSectionOverrides: (v) => (kept.sectionOverrides = v),
    });
    expect((kept.fields as Record<string, string>).s1).toBe('A held edit');
    const storedPayload = storedPayloadFromDraft(stored);
    const written = saveAfterOpen(stored, opened, kept);
    expect(written.fields).toEqual({ ...storedPayload.fields, s1: 'A held edit' });
    // Identity, customSections, overrides and mediaMap stay the stored ones: only the user's edit differs.
    // (An edited save mirrors the overrides onto ctx.sectionOverrides, as every edited save does.)
    const writtenCtx = { ...(written.ctx as Record<string, unknown>) };
    delete writtenCtx.sectionOverrides;
    expect(writtenCtx).toEqual(storedPayload.ctx);
    for (const k of ['customSections', 'sectionOverrides', 'mediaMap', 'cover', 'revisionRows'] as const) {
      expect([k, JSON.stringify(written[k] ?? null)]).toEqual([k, JSON.stringify(storedPayload[k] ?? null)]);
    }
    expect(sameBookIdentity(stored.ctx, written.ctx, doc)).toBe(true);
  });

  it('opening without clicking Keep leaves the saved row byte-identical, and a save then writes the stored payload unchanged', () => {
    const { doc, local, stored } = sameBookNewer();
    const before = JSON.stringify(stored);
    const store = memStore({ ['mci_om_draft_' + doc]: JSON.stringify(local) });
    const opened = openAsBuilderDoes(stored, { store, local });
    expect(JSON.stringify(stored)).toBe(before);
    const storedPayload = storedPayloadFromDraft(stored);
    expect(payloadEquals(saveAfterOpen(stored, opened), storedPayload)).toBe(true);
    expect(saveAfterOpen(stored, opened).fields).toEqual(storedPayload.fields);
  });

  it('a copy no newer than the saved book still opens the saved book: set aside, download only, never offered as Keep', () => {
    const { doc, local, stored } = sameBookNewer();
    for (const updatedAt of ['2026-01-01T00:00:00.000Z', '2025-06-01T00:00:00.000Z']) {
      const older: Book = { ...local, updatedAt };
      expect(decideLocalCopy(stored, older, doc)).toBe('older-same-template');
      const store = memStore({ ['mci_om_draft_' + doc]: JSON.stringify(older) });
      const opened = openAsBuilderDoes(stored, { store, local: older });
      expect(opened.setAside).toBe('kept');
      expect(opened.fields?.s1).toBe('older server copy');
      expect(heldCopyOffersKeep(stored, readHeldCopyRaw(store.getItem, doc), doc)).toBe(false);
    }
  });

  it('a copy of another template stays download-only: set aside, never offered as Keep, never applied', () => {
    const server = serverBookFor('ps-go-by');
    const doc = docOf(server);
    const foreign: Book = { ...server, ctx: { ...server.ctx, psTemplateId: 'ps-wtp' }, fields: { s1: 'WTP stock text' }, updatedAt: '2026-12-02T00:00:00.000Z' };
    expect(decideLocalCopy(server, foreign, doc)).toBe('other-template');
    const store = memStore({ ['mci_om_draft_' + doc]: JSON.stringify(foreign) });
    const opened = openAsBuilderDoes(server, { store, local: foreign });
    expect(opened.setAside).toBe('kept');
    expect(opened.fields?.s1).not.toBe('WTP stock text');
    expect(heldCopyOffersKeep(server, readHeldCopyRaw(store.getItem, doc), doc)).toBe(false);
  });
});

describe('every builder: the saved book is the authority', () => {
  it.each(BUILDERS)('%s: open then save with no edits writes the stored payload unchanged', (key) => {
    const server = serverBookFor(key);
    const doc = docOf(server);
    const stale = { ...foreignCtx(server.ctx, doc), client: 'Stale context client', description: 'from mci_om_context', documentNumber: doc, num: doc };
    const opened = openAsBuilderDoes(server, { store: memStore({ mci_om_context: JSON.stringify(stale) }) });
    const saved = saveAfterOpen(server, opened);
    expect(saved.fields).toEqual(server.fields);
    expect(saved.customSections).toEqual(server.customSections || {});
    expect(saved.sectionOverrides).toEqual((server.ctx.sectionOverrides as object) || {});
    expect(saved.mediaMap).toEqual(server.mediaMap || {});
    expect(identitySignature(bookIdentity(saved.ctx, doc))).toBe(identitySignature(bookIdentity(server.ctx, doc)));
    expect(String(saved.ctx.client || '')).not.toBe('Stale context client');
    expect(JSON.stringify(saved)).not.toContain('Stale context client');
    expect(JSON.stringify(saved)).not.toContain('from mci_om_context');
  });

  it.each(BUILDERS)('%s: a held browser copy is never merged into the open or the no-edit save', (key) => {
    const server = serverBookFor(key);
    const doc = docOf(server);
    const local: Book = {
      ...server,
      fields: { ...server.fields, s1: 'Held browser copy' },
      updatedAt: '2026-12-02T00:00:00.000Z',
    };
    expect(localCopyWins(server, local)).toBe(false);
    expect(resolveDraftForLoad(server, local)).toBe(server);
    const store = memStore({ ['mci_om_draft_' + doc]: JSON.stringify(local) });
    const opened = openAsBuilderDoes(server, { store, local });
    expect(opened.setAside).toBe('kept');
    expect(opened.fields?.s1).toBe('Saved body s1');
    expect(JSON.parse(readHeldCopy(store.getItem, doc)!.keys['mci_om_draft_']).fields.s1).toBe('Held browser copy');
    const saved = saveAfterOpen(server, opened);
    expect(saved.fields).toEqual(server.fields);
    expect(saved.fields.s1).toBe('Saved body s1');
  });

  it.each(BUILDERS)('%s: an explicit edit still saves and wins, without writing back unedited fill', (key) => {
    const server = serverBookFor(key);
    const opened = openAsBuilderDoes(server);
    const current = { ...(opened.state as Record<string, unknown>), fields: { ...(opened.fields || {}), s1: 'My explicit edit' } };
    const saved = saveAfterOpen(server, opened, current);
    expect(saved.fields.s1).toBe('My explicit edit');
    for (const [id, value] of Object.entries(server.fields)) {
      if (id === 's1') continue;
      expect(saved.fields[id]).toBe(value);
    }
    // Open-time stock fill for keys the stored book did not have is not written back.
    for (const id of Object.keys(saved.fields)) {
      if (id === 's1') continue;
      if (!(id in server.fields)) expect(saved.fields[id]).toBeUndefined();
    }
    expect(identitySignature(bookIdentity(saved.ctx, docOf(server)))).toBe(identitySignature(bookIdentity(server.ctx, docOf(server))));
  });

  it.each(BUILDERS)('%s: a stale shared context whose number matches never reaches the save', (key) => {
    const server = serverBookFor(key);
    const doc = docOf(server);
    // Same number, same locked identity, different job details — the original shared-slot shape.
    const stale = { ...server.ctx, client: 'STALE-CLIENT', description: 'STALE-DESC', documentNumber: doc, num: doc };
    const opened = openAsBuilderDoes(server, { store: memStore({ mci_om_context: JSON.stringify(stale) }) });
    expect(opened.ctx?.client).not.toBe('STALE-CLIENT');
    const saved = saveAfterOpen(server, opened);
    expect(JSON.stringify(saved.ctx)).not.toContain('STALE-CLIENT');
    expect(JSON.stringify(saved.ctx)).not.toContain('STALE-DESC');
    expect(saved.fields).toEqual(server.fields);
    expect(identitySignature(bookIdentity(saved.ctx, doc))).toBe(identitySignature(bookIdentity(server.ctx, doc)));
  });
});
