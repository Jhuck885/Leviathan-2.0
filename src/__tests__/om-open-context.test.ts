import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  contextAfterLoad,
  contextForOpenedManual,
  isMissingManual,
  isOpenedFromManual,
  missingManualMessage,
  OPENED_FROM_MANUAL,
  serverKnownKey,
  readOwnContext,
  readBootContext,
  isServerKnown,
  forgetDeletedBook,
  needsServerHold,
  LAUNCHED_HERE,
} from '@/lib/om-open-context';
import { openOmSession } from '@/lib/om-open-session';
import { startBlankOmSession } from '@/lib/om-start-blank';
import { normalizeContext } from '@/lib/om-builder-model';
import { markOwedServerSave, owedServerSaveKey } from '@/lib/om-save-command';

const A = 'MCI-PS-9999997-ALPHA-PUMPS-OMM-REV0';
const B = 'MCI-TRT-9999997-BRAVO-WET-OMM-REV0';

const ctxA = {
  documentNumber: A,
  num: A,
  projectType: 'PS',
  projectNumber: '9999997',
  client: 'Alpha Client',
  description: 'Alpha Pumps',
  docType: 'OMM',
  revision: '0',
  psTemplateId: 'ps-goby',
};
const ctxB = {
  documentNumber: B,
  num: B,
  projectType: 'TRT',
  projectNumber: '9999997',
  client: 'Bravo Client',
  description: 'Bravo WET',
  docType: 'OMM',
  revision: '0',
  wetTemplateId: 'plh-goby',
};

function storage(entries: Record<string, unknown>) {
  const map = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]));
  return (k: string) => map.get(k) ?? null;
}

/** What the builder would put in a save of the opened book: its context minus the flag. */
function savedFieldsOf(ctx: Record<string, unknown>) {
  const n = normalizeContext(ctx);
  return n && { client: n.client, description: n.description, projectType: n.projectType, projectNumber: n.projectNumber, revision: n.revision, wetTemplateId: n.wetTemplateId, psTemplateId: n.psTemplateId };
}

describe('builder context for the opened manual', () => {
  it('two tabs: A was opened last, B opened by link takes B\'s own details, not A\'s', () => {
    const get = storage({ ['mci_om_draft_' + B]: { documentNumber: B, ctx: ctxB } });
    const ctx = contextForOpenedManual(B, ctxA, readOwnContext(B, get));
    expect(ctx.documentNumber).toBe(B);
    expect(isOpenedFromManual(ctx)).toBe(true);
    expect(savedFieldsOf(ctx)).toEqual(savedFieldsOf(ctxB));
    expect(JSON.stringify(ctx)).not.toContain('Alpha');
  });

  it('two tabs, nothing of B in this browser: no A details; the server copy of B is adopted on load', () => {
    const first = contextForOpenedManual(B, ctxA, readOwnContext(B, storage({})));
    expect(JSON.stringify(first)).not.toContain('Alpha');
    expect(first.client).toBeUndefined();
    const loaded = contextAfterLoad(first, { ...ctxB, sectionOverrides: { hidden: ['s2_2_1'] } });
    expect(loaded.documentNumber).toBe(B);
    expect(savedFieldsOf(loaded)).toEqual(savedFieldsOf(ctxB));
  });

  it('B\'s saved fields are unchanged after opening it in a browser that last had A', () => {
    const get = storage({ ['mci_om_draft_' + B]: { documentNumber: B, ctx: { ...ctxB, client: 'Bravo (local, older)' } } });
    const first = contextForOpenedManual(B, ctxA, readOwnContext(B, get));
    // The server copy is newer and wins, as resolveDraftForLoad already decides for the rest of the book.
    const loaded = contextAfterLoad(first, ctxB);
    expect(savedFieldsOf(loaded)).toEqual(savedFieldsOf(ctxB));
  });

  it('reload of the same manual keeps its stored (latest) context, edits included', () => {
    const edited = { ...ctxB, client: 'Bravo Client (edited)' };
    const ctx = contextForOpenedManual(B, edited, readOwnContext(B, storage({ ['mci_om_draft_' + B]: { ctx: ctxB } })));
    expect(isOpenedFromManual(ctx)).toBe(false);
    expect(ctx.client).toBe('Bravo Client (edited)');
    // A launcher context is never replaced by the loaded copy.
    expect(contextAfterLoad(ctx, ctxB)).toBe(ctx);
  });

  it('reload with no stored context uses the manual\'s own local details', () => {
    const ctx = contextForOpenedManual(B, null, readOwnContext(B, storage({ ['mci_om_fields_' + B]: { ctx: ctxB } })));
    expect(savedFieldsOf(ctx)).toEqual(savedFieldsOf(ctxB));
  });


  it('stored spelling wins over URL casing when the same number matches loosely', () => {
    const asked = B.toLowerCase();
    const first = contextForOpenedManual(asked, null, null);
    expect(first.documentNumber).toBe(asked);
    const loaded = contextAfterLoad(first, { ...ctxB, documentNumber: B });
    expect(loaded.documentNumber).toBe(B);
  });

  it('a launcher (Generator / Dashboard / Copy) context for the same number is used as is', () => {
    const launched = { ...ctxB, client: 'Typed in Generator' };
    const ctx = contextForOpenedManual(B, launched, null);
    expect(ctx.client).toBe('Typed in Generator');
    expect(ctx[OPENED_FROM_MANUAL]).toBeUndefined();
  });

  it('a local draft whose context names another number is ignored', () => {
    const get = storage({ ['mci_om_draft_' + B]: { ctx: ctxA } });
    expect(readOwnContext(B, get)).toBeNull();
  });

  it('the division comes from the opened manual, not the last one', () => {
    const ctx = normalizeContext(contextForOpenedManual(B, ctxA, null));
    expect(ctx?.projectType).toBe('TRT');
    expect(ctx?.psTemplateId).toBeUndefined();
  });
});

describe('opening a manual the server no longer has (renamed or deleted), through the real launchers', () => {
  const OLD = 'MCI-PS-9999997-ALPHA-PUMPS-OMM-REV0';
  const NEW = 'MCI-PS-9999997-ALPHA2-PUMPS-OMM-REV0';
  const oldCtx = { ...ctxA, documentNumber: OLD, num: OLD };
  const newCtx = { ...ctxA, documentNumber: NEW, num: NEW };
  let map: Map<string, string>;
  let store: Storage;
  const assign = vi.fn();
  const reload = vi.fn();

  beforeEach(() => {
    map = new Map();
    store = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, String(v)),
      removeItem: (k: string) => void map.delete(k),
      clear: () => map.clear(),
      key: (i: number) => [...map.keys()][i] ?? null,
      get length() {
        return map.size;
      },
    } as Storage;
    assign.mockReset();
    reload.mockReset();
    vi.stubGlobal('localStorage', store);
    vi.stubGlobal('window', { location: { assign, reload, href: '' }, confirm: () => true });
    vi.stubGlobal('alert', vi.fn());
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) })));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const set = (k: string, v: unknown) => map.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  /** What the builder does at boot for ?doc=doc when the server answers status. */
  const open = (doc: string, status: number | null) => {
    const boot = readBootContext(doc, store)!;
    const known = (status === 200 && map.set(serverKnownKey(doc), '1'), isServerKnown(doc, (k) => store.getItem(k)));
    const missing = isMissingManual({ openedCtx: boot.ctx, serverStatus: status, serverKnown: known, launched: boot.launched });
    return { missing, hold: !missing && needsServerHold({ serverStatus: status, launched: boot.launched }), boot };
  };
  /** This browser had OLD open and saved on the server. */
  const knewOld = () => {
    set('mci_om_context', oldCtx);
    set('mci_om_draft_' + OLD, { documentNumber: OLD, ctx: oldCtx });
    set('mci_om_fields_' + OLD, { ctx: oldCtx });
    set(serverKnownKey(OLD), '1');
  };
  /** The Dashboard delete (DraftsList.removeOne): local draft and media, then forgetDeletedBook. */
  const dashboardDelete = (n: string) => {
    map.delete('mci_om_draft_' + n);
    map.delete('mci_om_media_' + n);
    forgetDeletedBook(n, store);
  };
  /** The Dashboard rename: the book moves on the server and the shared context names the new number. */
  const dashboardRename = () => set('mci_om_context', newCtx);

  it('a Dashboard delete also forgets a save still owed for that number (only that number)', () => {
    knewOld();
    markOwedServerSave(OLD, store, 1);
    markOwedServerSave(B, store, 2);
    dashboardDelete(OLD);
    expect(map.has(owedServerSaveKey(OLD))).toBe(false);
    expect(map.get(owedServerSaveKey(B))).toBe('2');
  });

  it('Generator Blank on a deleted number opens, and still opens on reload before its first save', () => {
    knewOld();
    dashboardDelete(OLD);
    expect(map.has(serverKnownKey(OLD))).toBe(false);
    expect(map.has('mci_om_context')).toBe(false);
    openOmSession({ documentNumber: OLD, projectType: 'PS', projectNumber: '9999997' }, { blank: true });
    expect(assign).toHaveBeenCalledWith(expect.stringContaining('doc='));
    expect(JSON.parse(map.get('mci_om_context')!)[LAUNCHED_HERE]).toBe(true);
    const first = open(OLD, 404);
    expect(first.boot.launched).toBe(true);
    expect(first.missing).toBe(false);
    // The mark is used once; the stored context no longer carries it.
    expect(JSON.parse(map.get('mci_om_context')!)[LAUNCHED_HERE]).toBeUndefined();
    const reloadBeforeSave = open(OLD, 404);
    expect(reloadBeforeSave.boot.launched).toBe(false);
    expect(reloadBeforeSave.missing).toBe(false);
    expect(reloadBeforeSave.hold).toBe(false);
  });

  it('Generator O&M on a renamed-away number opens', () => {
    knewOld();
    dashboardRename();
    // The old local copy is still in this browser (another tab wrote it back).
    openOmSession({ documentNumber: OLD, projectType: 'PS', projectNumber: '9999997', psTemplateId: 'ps-goby' });
    const r = open(OLD, 404);
    expect(r.missing).toBe(false);
    expect(map.get(serverKnownKey(OLD))).toBe('0');
    expect(open(OLD, 404).missing).toBe(false);
  });

  it('Blank Doc in the builder on a deleted number opens after its reload', async () => {
    knewOld();
    dashboardDelete(OLD);
    set('mci_om_context', oldCtx);
    expect(await startBlankOmSession()).toBe(true);
    expect(reload).toHaveBeenCalled();
    expect(open(OLD, 404).missing).toBe(false);
  });

  it('the old link after a rename is not opened, whichever number the shared context names', () => {
    knewOld();
    dashboardRename();
    expect(open(OLD, 404).missing).toBe(true);
    // Another tab still on the old number wrote the shared context and its local copy back.
    set('mci_om_context', oldCtx);
    expect(open(OLD, 404).missing).toBe(true);
  });

  it('the old link after a Dashboard delete is not opened', () => {
    knewOld();
    dashboardDelete(OLD);
    expect(open(OLD, 404).missing).toBe(true);
  });

  it('a book last opened before this change (no record) counts as known when a local copy exists', () => {
    set('mci_om_context', oldCtx);
    set('mci_om_draft_' + OLD, { documentNumber: OLD, ctx: oldCtx });
    expect(open(OLD, 404).missing).toBe(true);
    map.clear();
    set('mci_om_context', oldCtx);
    expect(open(OLD, 404).missing).toBe(false);
  });

  it('no definite answer (timeout, 5xx, 401) opens on hold; 200 and 404 do not hold; a launched book never holds', () => {
    knewOld();
    for (const status of [null, 500, 503, 401]) {
      const r = open(OLD, status);
      expect(r.missing).toBe(false);
      expect(r.hold).toBe(true);
    }
    expect(open(OLD, 200).hold).toBe(false);
    expect(needsServerHold({ serverStatus: null, launched: true })).toBe(false);
  });

  it('a 200 records the book as known', () => {
    set('mci_om_context', oldCtx);
    open(OLD, 200);
    expect(map.get(serverKnownKey(OLD))).toBe('1');
  });

  it('the message names the number and points to the Dashboard', () => {
    expect(missingManualMessage(OLD)).toContain(OLD);
    expect(missingManualMessage(OLD)).toContain('Dashboard');
    expect(serverKnownKey(' ' + OLD + ' ')).toBe('mci_om_server_known_' + OLD);
  });
});
