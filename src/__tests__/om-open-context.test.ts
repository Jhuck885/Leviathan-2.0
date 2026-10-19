import { describe, it, expect } from 'vitest';
import {
  contextAfterLoad,
  contextForOpenedManual,
  isMissingManual,
  isOpenedFromManual,
  missingManualMessage,
  OPENED_FROM_MANUAL,
  serverKnownKey,
  readOwnContext,
} from '@/lib/om-open-context';
import { normalizeContext } from '@/lib/om-builder-model';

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

describe('opening a manual the server no longer has (renamed or deleted)', () => {
  const OLD = 'MCI-PS-9999997-ALPHA-PUMPS-OMM-REV0';
  const NEW = 'MCI-PS-9999997-ALPHA2-PUMPS-OMM-REV0';
  const oldCtx = { ...ctxA, documentNumber: OLD, num: OLD };
  const newCtx = { ...ctxA, documentNumber: NEW, num: NEW };

  it('old link after a rename in this browser (shared context names the new number) is not opened', () => {
    const opened = contextForOpenedManual(OLD, newCtx, readOwnContext(OLD, storage({ ['mci_om_draft_' + OLD]: { ctx: oldCtx } })));
    expect(isMissingManual({ fromUrl: true, openedCtx: opened, serverStatus: 404, serverKnown: false })).toBe(true);
  });

  it('old link while the shared context and a stale local copy still name the old number is not opened', () => {
    // Another tab kept the old manual open and wrote it back locally after the rename.
    const opened = contextForOpenedManual(OLD, oldCtx, readOwnContext(OLD, storage({ ['mci_om_draft_' + OLD]: { ctx: oldCtx } })));
    expect(isOpenedFromManual(opened)).toBe(false);
    expect(isMissingManual({ fromUrl: true, openedCtx: opened, serverStatus: 404, serverKnown: true })).toBe(true);
  });

  it('a new book a launcher just started (never on the server) still opens', () => {
    const opened = contextForOpenedManual(OLD, oldCtx, null);
    expect(isMissingManual({ fromUrl: true, openedCtx: opened, serverStatus: 404, serverKnown: false })).toBe(false);
    expect(isMissingManual({ fromUrl: false, openedCtx: opened, serverStatus: 404, serverKnown: true })).toBe(false);
  });

  it('only a definite 404 blocks; a saved book, a network error or a server error opens as before', () => {
    const opened = contextForOpenedManual(OLD, newCtx, null);
    for (const status of [200, 500, 401, null]) {
      expect(isMissingManual({ fromUrl: true, openedCtx: opened, serverStatus: status, serverKnown: true })).toBe(false);
    }
  });

  it('the message names the number and points to the Dashboard', () => {
    expect(missingManualMessage(OLD)).toContain(OLD);
    expect(missingManualMessage(OLD)).toContain('Dashboard');
    expect(serverKnownKey(' ' + OLD + ' ')).toBe('mci_om_server_known_' + OLD);
  });
});
