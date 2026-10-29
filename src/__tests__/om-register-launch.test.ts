import { describe, it, expect } from 'vitest';
import type { DocumentRegisterEntry } from '@/domain/types';
import {
  fetchSavedBook,
  registerOmContext,
  registerRowOpensOm,
  writeLaunchContext,
} from '@/lib/om-register-launch';
import { LAUNCHED_HERE, isLaunchedHere, readBootContext } from '@/lib/om-open-context';
import { DEFAULT_WET_TEMPLATE_ID, NEW_BOOK_WET_TEMPLATE_ID } from '@/lib/om-wet-templates';
import { DEFAULT_PS_TEMPLATE_ID } from '@/lib/om-ps-templates';
import { DEFAULT_CP_TEMPLATE_ID } from '@/lib/om-cp-templates';

const WET_MASTER = 'UNNUMBERED-cnztfb3wvftg6ete7ccg';

/** A Storage with a size limit, like a browser's per-site quota. */
function quotaStore(limit: number, seed: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(seed));
  const writes: string[] = [];
  const used = () => [...data].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    data,
    writes,
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      const before = data.get(k);
      const next = used() - (before === undefined ? 0 : k.length + before.length) + k.length + v.length;
      if (next > limit) {
        const err = new Error("Setting the value of '" + k + "' exceeded the quota.");
        err.name = 'QuotaExceededError';
        throw err;
      }
      data.set(k, v);
      writes.push(k);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}

function row(over: Partial<DocumentRegisterEntry> = {}): DocumentRegisterEntry {
  return {
    id: 'r1',
    documentNumber: 'MCI\u2013TRT-9999997\u2013E2E CLIENT\u2013SITE RO\u2013OMM\u2013REV0.1',
    baseKey: 'k',
    projectType: 'TRT',
    projectTypeName: 'Treatment',
    projectNumber: '9999997',
    client: 'E2E CLIENT',
    description: 'SITE RO',
    category: 'om',
    docType: 'OMM',
    docTypeName: 'Operation & Maintenance Manual',
    revision: '0.1',
    revisionType: 'review',
    revisionLabel: 'Review',
    status: 'Current',
    createdAt: '2026-10-26T00:00:00.000Z',
    ...over,
  } as DocumentRegisterEntry;
}

describe('register O&M button', () => {
  it('starts a new book on a TRT row with the row number and the WET template', () => {
    const store = quotaStore(1e6);
    const entry = row();
    expect(registerRowOpensOm(entry)).toBe(true);
    expect(writeLaunchContext(entry.documentNumber, registerOmContext(entry), store)).toBe(true);
    const boot = readBootContext(entry.documentNumber, store);
    expect(boot?.launched).toBe(true);
    expect(boot?.ctx?.documentNumber).toBe(entry.documentNumber);
    expect(boot?.ctx?.wetTemplateId).toBe(NEW_BOOK_WET_TEMPLATE_ID);
    expect(DEFAULT_WET_TEMPLATE_ID).toBe('plh-goby');
    expect(store.getItem('mci_om_server_known_' + entry.documentNumber)).toBe('0');
  });

  it('still starts the book when this browser storage is full', () => {
    const entry = row();
    const old = JSON.stringify({ documentNumber: 'MCI-TRT-9999996-OLD-OMM-REV0.1', client: 'OLD', description: 'x'.repeat(600) });
    const filler = 'f'.repeat(5000);
    const store = quotaStore(filler.length + 6 + old.length + 'mci_om_context'.length, { filler, mci_om_context: old });
    expect(() => store.setItem('mci_om_context', JSON.stringify({ ...registerOmContext(entry), launchedHere: true, pad: 'y'.repeat(700) }))).toThrow(/quota/);
    expect(writeLaunchContext(entry.documentNumber, registerOmContext(entry), store)).toBe(true);
    const boot = readBootContext(entry.documentNumber, store);
    expect(boot?.launched).toBe(true);
    expect(boot?.ctx?.documentNumber).toBe(entry.documentNumber);
    expect(boot?.ctx?.wetTemplateId).toBe(NEW_BOOK_WET_TEMPLATE_ID);
    expect(store.getItem('filler')).toBe(filler);
  });

  it('reports failure and keeps the earlier context when the book cannot be stored', () => {
    const entry = row();
    const old = JSON.stringify({ documentNumber: 'MCI-TRT-9999996-OLD-OMM-REV0.1' });
    const store = quotaStore(200, { mci_om_context: old });
    expect(writeLaunchContext(entry.documentNumber, registerOmContext(entry), store)).toBe(false);
    expect(store.getItem('mci_om_context')).toBe(old);
    expect(store.getItem('mci_om_server_known_' + entry.documentNumber)).toBeNull();
  });

  it('never writes the WET master or any other book', () => {
    const masterDraft = JSON.stringify({ documentNumber: WET_MASTER, fields: { a: 'b' } });
    const store = quotaStore(1e6, { ['mci_om_draft_' + WET_MASTER]: masterDraft });
    const entry = row();
    writeLaunchContext(entry.documentNumber, registerOmContext(entry), store);
    expect(store.writes.every((k) => !k.includes(WET_MASTER))).toBe(true);
    expect(store.writes.sort()).toEqual(['mci_om_context', 'mci_om_server_known_' + entry.documentNumber].sort());
    expect(store.getItem('mci_om_draft_' + WET_MASTER)).toBe(masterDraft);
    expect(JSON.stringify(registerOmContext(entry))).not.toContain('UNNUMBERED');
  });

  it('keeps the other systems and Engineering O&M as before', () => {
    expect(registerOmContext(row({ projectType: 'PS' })).psTemplateId).toBe(DEFAULT_PS_TEMPLATE_ID);
    expect(registerOmContext(row({ projectType: 'FB' })).psTemplateId).toBe(DEFAULT_PS_TEMPLATE_ID);
    expect(registerOmContext(row({ projectType: 'CP' })).psTemplateId).toBe(DEFAULT_CP_TEMPLATE_ID);
    expect(registerOmContext(row({ projectType: 'PS' })).wetTemplateId).toBeUndefined();
    const eng = registerOmContext(row({ category: 'eng', docType: 'OMM' } as Partial<DocumentRegisterEntry>));
    expect(eng.blankDocument).toBe('1');
    expect(eng.wetTemplateId).toBeUndefined();
    expect(registerRowOpensOm(row({ status: 'Superseded' } as Partial<DocumentRegisterEntry>))).toBe(false);
  });
});

/** quotaStore with the length/key() a browser Storage has. */
function browserStore(limit: number, seed: Record<string, string>) {
  const s = quotaStore(limit, seed);
  return Object.assign(s, {
    get length() {
      return s.data.size;
    },
    key: (i: number) => [...s.data.keys()][i] ?? null,
  });
}

describe('register O&M button with a full browser storage', () => {
  const doc = 'MCI-TRT-9999996-OLD-OMM-REV0.1';
  const fields = { a: 'x'.repeat(800) };
  const savedAt = '2026-10-26T19:00:00.000Z';
  const draft = JSON.stringify({ documentNumber: doc, fields, cover: {}, revisionRows: [], sectionOverrides: {}, ctx: { documentNumber: doc }, customSections: { c: 1 }, savedAt });
  const pack = JSON.stringify({ fields, cover: {}, revisionRows: [], sectionOverrides: {}, ctx: { documentNumber: doc }, savedAt });

  it('makes room from exact duplicate side copies only, and opens the new book', () => {
    const changed = JSON.stringify({ fields: { a: 'newer' }, cover: {}, revisionRows: [], sectionOverrides: {}, ctx: {}, savedAt: '2026-10-26T19:05:00.000Z' });
    const seed = {
      ['mci_om_draft_' + doc]: draft,
      ['mci_om_fields_' + doc]: pack,
      ['mci_om_customs_' + doc]: JSON.stringify({ c: 1 }),
      'mci_om_draft_MCI-TRT-9999995-B-OMM-REV0.1': draft,
      'mci_om_fields_MCI-TRT-9999995-B-OMM-REV0.1': changed,
      ['mci_om_draft_' + WET_MASTER]: draft,
      ['mci_om_fields_' + WET_MASTER]: pack,
      mci_om_context: '{}',
    };
    const size = Object.entries(seed).reduce((n, [k, v]) => n + k.length + v.length, 0);
    const store = browserStore(size + 50, seed);
    const entry = row();
    expect(writeLaunchContext(entry.documentNumber, registerOmContext(entry), store)).toBe(true);
    expect(readBootContext(entry.documentNumber, store)?.ctx?.wetTemplateId).toBe(NEW_BOOK_WET_TEMPLATE_ID);
    expect(store.getItem('mci_om_fields_' + doc)).toBeNull();
    expect(store.getItem('mci_om_draft_' + doc)).toBe(draft);
    expect(store.getItem('mci_om_fields_MCI-TRT-9999995-B-OMM-REV0.1')).toBe(changed);
    expect(store.getItem('mci_om_fields_' + WET_MASTER)).toBe(pack);
    expect(store.getItem('mci_om_draft_' + WET_MASTER)).toBe(draft);
  });

  it('removes nothing when a side copy differs from the full copy', () => {
    const other = JSON.stringify({ ...JSON.parse(pack), savedAt: '2026-10-26T19:09:00.000Z' });
    const seed = { ['mci_om_draft_' + doc]: draft, ['mci_om_fields_' + doc]: other, mci_om_context: '{}' };
    const size = Object.entries(seed).reduce((n, [k, v]) => n + k.length + v.length, 0);
    const store = browserStore(size + 50, seed);
    const entry = row();
    expect(writeLaunchContext(entry.documentNumber, registerOmContext(entry), store)).toBe(false);
    expect(store.getItem('mci_om_fields_' + doc)).toBe(other);
    expect(store.getItem('mci_om_context')).toBe('{}');
  });
});

function fakeFetch(status: number, body: unknown): typeof fetch {
  return (async (url: string) => {
    fakeFetch.urls.push(String(url));
    return { status, ok: status >= 200 && status < 300, json: async () => body } as Response;
  }) as unknown as typeof fetch;
}
fakeFetch.urls = [] as string[];

describe('register O&M button on a number that already has a book', () => {
  it('keeps the template saved with the book instead of the RO Template', async () => {
    const entry = row();
    const saved = await fetchSavedBook(entry.documentNumber, fakeFetch(200, { draft: { ctx: { documentNumber: entry.documentNumber, wetTemplateId: 'mmf-filter-maint' } } }));
    expect(saved.status).toBe('exists');
    const ctx = registerOmContext(entry, saved);
    expect(ctx.wetTemplateId).toBe('mmf-filter-maint');
    expect(ctx.documentNumber).toBe(entry.documentNumber);
    const store = quotaStore(1e6);
    expect(writeLaunchContext(entry.documentNumber, ctx, store)).toBe(true);
    expect(readBootContext(entry.documentNumber, store)?.ctx?.wetTemplateId).toBe('mmf-filter-maint');
    expect(fakeFetch.urls.at(-1)).toBe('/api/drafts/' + encodeURIComponent(entry.documentNumber));
  });

  it('does not force a template on a saved book that has none', async () => {
    const saved = await fetchSavedBook('n', fakeFetch(200, { draft: { ctx: { documentNumber: 'n' } } }));
    expect(registerOmContext(row(), saved).wetTemplateId).toBeUndefined();
    const ps = await fetchSavedBook('n', fakeFetch(200, { draft: { ctx: { psTemplateId: 'blank' } } }));
    expect(registerOmContext(row({ projectType: 'PS' }), ps).psTemplateId).toBe('blank');
  });

  it('starts a new book (404) on the RO Template, and keeps the default when the server gives no answer', async () => {
    const fresh = await fetchSavedBook('n', fakeFetch(404, { error: 'not found' }));
    expect(fresh.status).toBe('new');
    expect(registerOmContext(row(), fresh).wetTemplateId).toBe(NEW_BOOK_WET_TEMPLATE_ID);
    const down = await fetchSavedBook('n', fakeFetch(503, {}));
    expect(down.status).toBe('unknown');
    expect(registerOmContext(row(), down).wetTemplateId).toBe('plh-goby');
    const thrown = await fetchSavedBook('n', (async () => { throw new Error('offline'); }) as unknown as typeof fetch);
    expect(thrown.status).toBe('unknown');
  });
});

describe('register O&M button stored context (single launch mark)', () => {
  it('stores exactly what the earlier hard-coded launchedHere version stored, in the same order', () => {
    for (const entry of [row(), row({ projectType: 'PS' }), row({ category: 'eng', docType: 'OMM' } as Partial<DocumentRegisterEntry>)]) {
      const ctx = registerOmContext(entry);
      const store = quotaStore(1e6);
      expect(writeLaunchContext(entry.documentNumber, ctx, store)).toBe(true);
      expect(store.getItem('mci_om_context')).toBe(JSON.stringify({ ...ctx, launchedHere: true }));
      expect(store.writes).toEqual(['mci_om_context', 'mci_om_server_known_' + entry.documentNumber]);
      expect(store.getItem('mci_om_server_known_' + entry.documentNumber)).toBe('0');
      expect(ctx).not.toHaveProperty('launchedHere');
    }
  });

  it('takes the mark from launchContext rather than its own copy', () => {
    const entry = row();
    const store = quotaStore(1e6);
    writeLaunchContext(entry.documentNumber, registerOmContext(entry), store);
    const stored = JSON.parse(store.getItem('mci_om_context') as string);
    expect(stored[LAUNCHED_HERE]).toBe(true);
    expect(isLaunchedHere(stored)).toBe(true);
  });
});
