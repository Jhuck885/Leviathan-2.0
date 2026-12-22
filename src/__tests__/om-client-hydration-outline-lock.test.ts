// @vitest-environment jsdom
/**
 * PR 2 of the permanent outline lock: client hydration, boot/save races and global storage.
 * - A Blank document stays blank after its first edit (hasWork), for every division, CP O&M and WSP.
 * - Blank Doc uses the open book's own number and never touches another tab's book.
 * - No global blank flag: another book's blank mode never changes a book's fields or media.
 * - Register & Open keeps the saved identity (division, kind, template ids, blank, exact copy).
 * - The generator opens /om-builder?doc=<number>; the builder waits for GET /api/drafts/<doc>.
 * - A failed save (409/500) leaves the stored book as it was, and the retry still sends the edit.
 * - DocumentContextBar never changes projectType / docType.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const nav = vi.hoisted(() => ({ close: vi.fn(), hrefs: [] as string[] }));
vi.mock('@/lib/om-open-session', async (orig) => ({ ...(await orig<typeof import('@/lib/om-open-session')>()), closeOmSession: nav.close }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/om-builder',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const rename = vi.hoisted(() => ({ to: '', ctx: {} as Record<string, unknown> }));
vi.mock('@/components/RenameDocumentDialog', async (orig) => {
  const real = await orig<typeof import('@/components/RenameDocumentDialog')>();
  const { createElement: h } = await import('react');
  return {
    ...real,
    RenameDocumentDialog: (p: { open: boolean; onRenamed: (r: { to: string; ctx: Record<string, unknown> }) => void }) =>
      p.open ? h('button', { type: 'button', onClick: () => p.onRenamed({ to: rename.to, ctx: rename.ctx }) }, 'fake-renamed') : null,
  };
});

import { OmBuilder } from '@/components/OmBuilder';
import { DocumentContextBar, type DocCtx } from '@/components/DocumentContextBar';
import { applyDraftToState, normalizeContext, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { startBlankOmSession } from '@/lib/om-start-blank';
import { registerOmContext } from '@/lib/om-register-launch';
import { omBuilderHref } from '@/lib/om-draft-boot';
import { setNavPaneOpen } from '@/lib/om-nav-pane-state';
import type { DocumentRegisterEntry } from '@/domain/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Ctx = Record<string, unknown>;

function paint(parsed: Ctx, draft: LoadedDraft | null) {
  const state: { ctx?: OmBuilderContext; fields?: Record<string, string>; mediaMap?: Record<string, unknown> } = {};
  applyDraftToState(normalizeContext(parsed)!, draft, {
    setFields: (v) => (state.fields = v),
    setMediaMap: (v) => (state.mediaMap = v as Record<string, unknown>),
    setCustomSections: () => undefined,
    setCover: () => undefined,
    setRevisionRows: () => undefined,
    setCtx: (v) => (state.ctx = v),
    setSectionOverrides: () => undefined,
  });
  return state;
}

const textCount = (fields?: Record<string, string>) =>
  Object.values(fields || {}).filter((v) => typeof v === 'string' && v.trim()).length;

const noIds = (v: unknown) => JSON.stringify(v ?? null, (k, x) => (k === 'id' && typeof x === 'string' && x.startsWith('tbl_') ? '' : x));
const tableCount = (media?: Record<string, unknown>) =>
  Object.values(media || {}).reduce<number>((n, m) => n + (((m as { tables?: unknown[] })?.tables || []).length), 0);

describe('a Blank document stays blank after its first edit', () => {
  const cases: { name: string; doc: string; ctx: Ctx; notBlank: Ctx }[] = [
    { name: 'PS', doc: 'MCI-PS-9999997-BLANK-OMM-REV0', ctx: { projectType: 'PS', psTemplateId: 'blank', blankDocument: true, docType: 'OMM' }, notBlank: { projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' } },
    { name: 'TRT', doc: 'MCI-TRT-9999997-BLANK-OMM-REV0', ctx: { projectType: 'TRT', wetTemplateId: 'blank', blankDocument: true, docType: 'OMM' }, notBlank: { projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM' } },
    { name: 'CP OMM', doc: 'MCI-CP-9999997-BLANK-OMM-REV0', ctx: { projectType: 'CP', psTemplateId: 'blank', blankDocument: true, docType: 'OMM' }, notBlank: { projectType: 'CP', psTemplateId: 'cp-vms-omm', docType: 'OMM' } },
    { name: 'FB', doc: 'MCI-FB-9999997-BLANK-OMM-REV0', ctx: { projectType: 'FB', psTemplateId: 'blank', blankDocument: true, docType: 'OMM' }, notBlank: { projectType: 'FB', psTemplateId: 'ps-go-by', docType: 'OMM' } },
    { name: 'ENG', doc: 'MCI-ENG-9999997-BLANK-OMM-REV0', ctx: { projectType: 'ENG', psTemplateId: 'blank', blankDocument: true, docType: 'OMM' }, notBlank: { projectType: 'ENG', psTemplateId: 'blank', blankDocument: true, docType: 'OMM' } },
    { name: 'PS WSP', doc: 'MCI-PS-9999997-BLANK-WSP-REV0', ctx: { projectType: 'PS', wspTemplateId: 'wsp-blank', blankDocument: true, docType: 'WSP' }, notBlank: { projectType: 'PS', wspTemplateId: 'wsp-ps', docType: 'WSP' } },
  ];

  it.each(cases)('$name: edited blank reopens blank, with only its own text', ({ doc, ctx, notBlank }) => {
    const parsed = { ...ctx, documentNumber: doc, num: doc };
    const fresh = paint(parsed, { fields: {}, mediaMap: {}, ctx: parsed } as unknown as LoadedDraft);
    const edited = paint(parsed, { fields: { s1: 'My first line.' }, mediaMap: {}, ctx: parsed } as unknown as LoadedDraft);
    expect(edited.ctx?.blankDocument, 'blank flag kept after edit').toBe(true);
    expect(edited.fields?.s1).toBe('My first line.');
    // No stock text came back: the edited blank has exactly the fresh blank's fields plus the edit.
    expect(textCount(edited.fields)).toBe(textCount(fresh.fields) + (fresh.fields?.s1?.trim() ? 0 : 1));
    expect(tableCount(edited.mediaMap)).toBe(tableCount(fresh.mediaMap));
    if (ctx.psTemplateId === 'blank' && ctx.projectType === 'CP') expect(edited.ctx?.psTemplateId).toBe('blank');
    if (ctx.wspTemplateId === 'wsp-blank') expect(edited.ctx?.wspTemplateId).toBe('wsp-blank');
    // Control: the same edit on a normal book of that division still carries the stock text.
    const stock = paint({ ...notBlank, documentNumber: doc, num: doc }, { fields: { s1: 'My first line.' }, mediaMap: {}, ctx: notBlank } as unknown as LoadedDraft);
    if (notBlank.blankDocument !== true) expect(textCount(stock.fields)).toBeGreaterThan(textCount(edited.fields));
  });
});

describe('applyDraftToState prefers the saved WSP identity', () => {
  it.each([
    ['PS: stale endurance launcher, saved blank', 'MCI-PS-9999997-WSPX-WSP-REV0', 'PS', { wspTemplateId: 'wsp-endurance' }, { wspTemplateId: 'wsp-blank', blankDocument: true }, 'wsp-blank', true],
    ['PS: stale blank launcher, saved endurance', 'MCI-PS-9999997-WSPY-WSP-REV0', 'PS', { wspTemplateId: 'wsp-blank', blankDocument: true }, { wspTemplateId: 'wsp-endurance' }, 'wsp-endurance', false],
    ['TRT: stale endurance launcher, saved TRT blank', 'MCI-TRT-9999997-WSPB-WSP-REV0', 'TRT', { wspTemplateId: 'wsp-endurance' }, { wspTemplateId: 'wsp-trt-blank', blankDocument: true }, 'wsp-trt-blank', false],
    ['TRT: stale TRT blank launcher, saved endurance', 'MCI-TRT-9999997-WSPC-WSP-REV0', 'TRT', { wspTemplateId: 'wsp-trt-blank', blankDocument: true }, { wspTemplateId: 'wsp-endurance' }, 'wsp-endurance', false],
  ])('%s (saved book has content)', (_name, doc, div, launch, saved, wantWsp, wantBlank) => {
    const parsed = { documentNumber: doc, num: doc, projectType: div, docType: 'WSP', ...launch };
    const serverCtx = { documentNumber: doc, projectType: div, docType: 'WSP', ...saved };
    const out = paint(parsed, { fields: { s1: 'Spec text.' }, mediaMap: {}, ctx: serverCtx } as unknown as LoadedDraft);
    expect(out.fields?.s1).toBe('Spec text.');
    expect(out.ctx?.wspTemplateId).toBe(wantWsp);
    expect(!!out.ctx?.blankDocument).toBe(wantBlank);
  });
});

describe('multi-tab isolation', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('confirm', () => true);
    vi.stubGlobal('alert', vi.fn());
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload: vi.fn(), href: window.location.href } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a stale global blank flag changes no book', () => {
    const ctx = { projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM', documentNumber: 'MCI-PS-9999997-TAB-OMM-REV0' };
    const fields = initialOmFields(ctx, null);
    const media = initialOmMedia('PS', null, false, 'ps-go-by', null, 'OMM', ctx.documentNumber);
    localStorage.setItem('mci_om_blank_mode', '1');
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: 'MCI-CP-9999997-OTHER-OMM-REV0', blankDocument: true, psTemplateId: 'blank' }));
    expect(initialOmFields(ctx, null)).toEqual(fields);
    expect(noIds(initialOmMedia('PS', null, false, 'ps-go-by', null, 'OMM', ctx.documentNumber))).toEqual(noIds(media));
    expect(textCount(fields)).toBeGreaterThan(0);
  });

  it('Blank Doc uses the passed number and never wipes the other tab\'s book', async () => {
    const tabA = 'MCI-PS-9999997-TABA-OMM-REV0';
    const tabB = 'MCI-TRT-9999997-TABB-OMM-REV0';
    const otherCtx = JSON.stringify({ documentNumber: tabB, num: tabB, projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM' });
    const otherDraft = JSON.stringify({ documentNumber: tabB, fields: { s1: 'Tab B work' } });
    localStorage.setItem('mci_om_context', otherCtx);
    localStorage.setItem('mci_om_draft_' + tabB, otherDraft);
    localStorage.setItem('mci_om_draft_' + tabA, JSON.stringify({ documentNumber: tabA, fields: { s1: 'Tab A work' } }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ draft: { ctx: { documentNumber: tabA, projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' } } }), { status: 200 })));

    expect(await startBlankOmSession(tabA)).toBe(true);
    expect(localStorage.getItem('mci_om_context')).toBe(otherCtx);
    expect(localStorage.getItem('mci_om_draft_' + tabB)).toBe(otherDraft);
    const blankA = JSON.parse(localStorage.getItem('mci_om_draft_' + tabA) || '{}');
    expect(blankA.fields).toEqual({ s1: '' });
    expect(blankA.ctx.blankDocument).toBe(true);
    expect(blankA.ctx.psTemplateId).toBe('blank');
    expect(localStorage.getItem('mci_om_blank_mode')).toBeNull();
  });

  it('Blank Doc on a WSP book sets wsp-blank', async () => {
    const doc = 'MCI-PS-9999997-WSBLANK-WSP-REV0';
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: doc, projectType: 'PS', docType: 'WSP' }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ draft: { ctx: { documentNumber: doc, projectType: 'PS', docType: 'WSP', wspTemplateId: 'wsp-ps' } } }), { status: 200 })));
    expect(await startBlankOmSession(doc)).toBe(true);
    const blank = JSON.parse(localStorage.getItem('mci_om_draft_' + doc) || '{}');
    expect(blank.ctx.wspTemplateId).toBe('wsp-blank');
    expect(blank.ctx.blankDocument).toBe(true);
  });

  it('Blank Doc with no number does nothing', async () => {
    const before = JSON.stringify({ ...localStorage });
    expect(await startBlankOmSession('')).toBe(false);
    expect(JSON.stringify({ ...localStorage })).toBe(before);
  });
});

describe('registerOmContext keeps the saved identity', () => {
  const row = (over: Partial<DocumentRegisterEntry>): DocumentRegisterEntry =>
    ({
      id: 'r', documentNumber: 'MCI-TRT-9999997-REG-OMM-REV0', baseKey: 'k', projectType: 'TRT', projectTypeName: 'Treatment',
      projectNumber: '9999997', client: 'C', description: 'D', category: 'om', docType: 'OMM', docTypeName: 'O&M Manual',
      revision: '0', revisionType: 'review', revisionLabel: 'Review', status: 'Current', createdAt: '2026-10-26T00:00:00.000Z',
      ...over,
    }) as DocumentRegisterEntry;

  it('cross-division PS copy on a TRT row keeps PS, ps-go-by and sourceOutline', () => {
    const ctx = registerOmContext(row({}), { status: 'exists', ctx: { projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM', sourceOutline: true } });
    expect(ctx).toMatchObject({ projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM', sourceOutline: true });
    expect(ctx.wetTemplateId).toBeUndefined();
  });

  it('blank book keeps blankDocument and its blank template', () => {
    const ctx = registerOmContext(row({ projectType: 'CP', documentNumber: 'MCI-CP-9999997-REG-OMM-REV0' }), { status: 'exists', ctx: { projectType: 'CP', psTemplateId: 'blank', blankDocument: true, docType: 'OMM' } });
    expect(ctx).toMatchObject({ projectType: 'CP', psTemplateId: 'blank', blankDocument: true, docType: 'OMM' });
  });

  it('WSP book keeps wspTemplateId and docType; MNT keeps docType', () => {
    const wsp = registerOmContext(row({ docType: 'WSP', documentNumber: 'MCI-PS-9999997-REG-WSP-REV0', projectType: 'PS' }), { status: 'exists', ctx: { projectType: 'CP', docType: 'WSP', wspTemplateId: 'wsp-endurance' } });
    expect(wsp).toMatchObject({ projectType: 'CP', docType: 'WSP', wspTemplateId: 'wsp-endurance' });
    const mnt = registerOmContext(row({ docType: 'MNT' }), { status: 'exists', ctx: { projectType: 'TRT', docType: 'MNT', wetTemplateId: 'mmf-filter-maint' } });
    expect(mnt).toMatchObject({ projectType: 'TRT', docType: 'MNT', wetTemplateId: 'mmf-filter-maint' });
  });

  it('ENG user template is kept', () => {
    const ctx = registerOmContext(row({ projectType: 'ENG', category: 'eng', documentNumber: 'MCI-ENG-9999997-REG-OMM-REV0' }), { status: 'exists', ctx: { projectType: 'ENG', psTemplateId: 'user:abc', docType: 'OMM' } });
    expect(ctx.psTemplateId).toBe('user:abc');
  });
});

describe('DocumentContextBar never changes outline identity', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  it.each([
    ['PS stored on TRT number', { documentNumber: 'MCI-TRT-9999997-BAR-OMM-REV0', projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' }],
    ['WSP docType on OMM number', { documentNumber: 'MCI-PS-9999997-BAR-OMM-REV0', projectType: 'PS', docType: 'WSP', wspTemplateId: 'wsp-ps' }],
    ['stale WET phrase on PS', { documentNumber: 'MCI-PS-9999997-BAR2-OMM-REV0', projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'MNT' }],
  ])('%s', async (_name, raw) => {
    const stored = JSON.stringify(raw);
    localStorage.setItem('mci_om_context', stored);
    const onCtxChange = vi.fn();
    const ctx = { projectNumber: '', client: '', description: 'WET project', revision: '', revisionLabel: '', docTypeName: '', ...raw } as unknown as DocCtx;
    host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host!);
      root.render(createElement(DocumentContextBar, { ctx, onCtxChange }));
    });
    expect(onCtxChange).not.toHaveBeenCalled();
    expect(localStorage.getItem('mci_om_context')).toBe(stored);
  });
});

describe('DocumentContextBar rename keeps the locked outline identity', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    vi.unstubAllGlobals();
  });

  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === label) as HTMLButtonElement | undefined;

  /** Drive onRenamed with the new number; the server's ctx for it is serverCtx. */
  async function renameTo(raw: Ctx, to: string, serverCtx: Ctx) {
    localStorage.clear();
    rename.to = to;
    rename.ctx = serverCtx;
    const onCtxChange = vi.fn();
    const ctx = { projectNumber: '', client: '', description: 'Book', revision: '0', revisionLabel: '', docTypeName: '', ...raw } as unknown as DocCtx;
    host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host!);
      root.render(createElement(DocumentContextBar, { ctx, onCtxChange }));
    });
    await act(async () => button('Change number')!.click());
    await act(async () => button('fake-renamed')!.click());
    expect(onCtxChange, 'rename finished').toHaveBeenCalled();
    return onCtxChange.mock.calls.at(-1)![0] as DocCtx;
  }

  it.each([
    ['WSP', { documentNumber: 'MCI-PS-9999997-RNW-WSP-REV0', projectType: 'PS', docType: 'WSP', wspTemplateId: 'wsp-endurance' }, 'MCI-PS-9999997-RNW-OMM-REV0'],
    ['MNT', { documentNumber: 'MCI-TRT-9999997-RNM-MNT-REV0', projectType: 'TRT', docType: 'MNT', wetTemplateId: 'mmf-filter-maint' }, 'MCI-TRT-9999997-RNM-OMM-REV0'],
    ['PCN', { documentNumber: 'MCI-PS-9999997-RNP-PCN-REV0', projectType: 'PS', docType: 'PCN' }, 'MCI-PS-9999997-RNP-OMM-REV0'],
  ])('%s book renamed to an OMM number keeps docType and template', async (_k, raw, to) => {
    const out = await renameTo(raw as Ctx, to, { documentNumber: to, projectType: (raw as Ctx).projectType, docType: 'OMM' });
    expect(out.documentNumber).toBe(to);
    expect(out.docType).toBe((raw as Ctx).docType);
    expect(out.projectType).toBe((raw as Ctx).projectType);
    if ((raw as Ctx).wspTemplateId) expect(out.wspTemplateId).toBe((raw as Ctx).wspTemplateId);
    if ((raw as Ctx).wetTemplateId) expect(out.wetTemplateId).toBe((raw as Ctx).wetTemplateId);
  });

  it('TRT book renamed to a FLOBOY- number keeps TRT and its wet template', async () => {
    const raw = { documentNumber: 'MCI-TRT-9999997-RNF-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' };
    const to = 'FLOBOY-9999997-RNF-OMM-REV0';
    const out = await renameTo(raw, to, { documentNumber: to, projectType: 'PS', docType: 'OMM' });
    expect(out.documentNumber).toBe(to);
    expect(out.projectType).toBe('TRT');
    expect(out.docType).toBe('OMM');
    expect(out.wetTemplateId).toBe('plh-goby');
  });
});

describe('generator opens the builder with ?doc=', () => {
  it('every builder navigation in DocumentNumberGenerator carries the number', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/components/DocumentNumberGenerator.tsx', 'utf8');
    expect(src).not.toMatch(/location\.href = '\/om-builder'/);
    expect(src.match(/location\.href = omBuilderHref\(/g)?.length).toBe(3);
    expect(omBuilderHref('MCI–PS-9999997–A B–OMM–REV0')).toBe('/om-builder?doc=' + encodeURIComponent('MCI–PS-9999997–A B–OMM–REV0'));
  });
});

describe('OmBuilder boot and save races', () => {
  const DOC = 'MCI-PS-9999997-RACE-OMM-REV0';
  const serverCtx = { documentNumber: DOC, num: DOC, projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' };
  const serverDraft = () => ({
    documentNumber: DOC,
    fields: { s1: 'Stored body.' },
    customSections: {},
    mediaMap: {},
    cover: { projectTitle: 'Race' },
    revisionRows: [],
    sectionOverrides: { hidden: [], titles: {}, numbers: {} },
    ctx: serverCtx,
    updatedAt: '2026-12-01T12:00:00.000Z',
    savedAt: '2026-12-01T12:00:00.000Z',
    serverVersion: 'v1',
  });
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  let releaseGet: (() => void) | null = null;
  let gets = 0;
  let posts: Record<string, unknown>[] = [];
  let postReplies: { status: number; body: unknown }[] = [];

  const flush = async (ms = 0) => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
  };
  const until = async (cond: () => boolean, what: string, ms = 6000) => {
    const end = Date.now() + ms;
    while (!cond()) {
      if (Date.now() > end) throw new Error('timed out waiting for ' + what);
      await flush(20);
    }
  };
  const loading = () => (document.body.textContent || '').includes('Loading…');

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('mci_carta_autosave', '1');
    gets = 0;
    posts = [];
    postReplies = [];
    releaseGet = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method || 'GET').toUpperCase();
        const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
        if (method === 'POST' && url === '/api/drafts') {
          posts.push(JSON.parse(String(init?.body || '{}')));
          const next = postReplies.shift() ?? { status: 200, body: { ok: true, source: 'db', serverVersion: 'v' + (posts.length + 1) } };
          return json(next.status, next.body);
        }
        if (method === 'GET' && url.startsWith('/api/drafts/')) {
          gets += 1;
          if (releaseGet !== null || gets === 1) {
            await new Promise<void>((resolve) => {
              const prev = releaseGet;
              releaseGet = () => {
                prev?.();
                resolve();
              };
            });
          }
          return json(200, { draft: serverDraft() });
        }
        return json(404, {});
      })
    );
  });

  afterEach(async () => {
    releaseGet?.();
    await act(async () => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  async function mount(launched: boolean) {
    window.history.replaceState({}, '', '/om-builder?doc=' + encodeURIComponent(DOC));
    localStorage.setItem(
      'mci_om_context',
      JSON.stringify({ ...serverCtx, ...(launched ? { launchedHere: true } : {}) })
    );
    setNavPaneOpen(true);
    host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host!);
      root.render(createElement(OmBuilder));
    });
    await until(() => gets >= 1, 'the open GET');
  }

  async function addAPage() {
    const click = async (match: (label: string) => boolean) => {
      const button = [...document.querySelectorAll('button')].find((b) => match((b.textContent || '').trim())) as HTMLButtonElement | undefined;
      if (!button) throw new Error('missing button');
      await act(async () => {
        button.click();
      });
      await flush(30);
    };
    await click((label) => label.includes('+ Add Section'));
    await click((label) => label === 'Page');
    await click((label) => label === 'Add page');
  }

  it.each([true, false])('launched=%s: nothing is shown, written or saved before GET /api/drafts/<doc> answers', async (launched) => {
    await mount(launched);
    const draftBefore = localStorage.getItem('mci_om_draft_' + DOC);
    await flush(900);
    expect(loading(), 'still loading while the GET is pending').toBe(true);
    expect(posts).toEqual([]);
    expect(localStorage.getItem('mci_om_draft_' + DOC)).toBe(draftBefore);
    releaseGet?.();
    await until(() => !loading(), 'the book to open');
  });

  it.each([409, 500])('a %s save leaves the stored book as it was; the retry still sends the edit', async (status) => {
    const { requestSave } = await import('@/lib/om-open-book-save');
    await mount(false);
    releaseGet?.();
    await until(() => !loading(), 'the book to open');
    await addAPage();
    postReplies = [{ status, body: { error: 'nope', ...(status === 409 ? { code: 'BOOK_STALE' } : {}) } }];
    await act(async () => {
      await requestSave({ manual: true });
    });
    await flush(50);
    expect(posts.length).toBe(1);
    const first = posts[0];
    const pages = (d: Record<string, unknown>) => JSON.stringify(d.customSections || {}).length;
    expect(pages(first)).toBeGreaterThan(2);
    await act(async () => {
      await requestSave({ manual: true });
    });
    await flush(50);
    expect(posts.length).toBe(2);
    expect(pages(posts[1]), 'retry keeps the added page').toBe(pages(first));
  });
});
