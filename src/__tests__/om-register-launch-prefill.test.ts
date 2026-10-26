import { describe, it, expect } from 'vitest';
import type { DocumentRegisterEntry } from '@/domain/types';
import { registerOmContext, writeLaunchContext } from '@/lib/om-register-launch';
import { readBootContext } from '@/lib/om-open-context';
import { normalizeContext } from '@/lib/om-builder-model';
import { isPlaceholderDocNumber, manualStatusOf } from '@/lib/om-unnumbered';
import { NEW_BOOK_WET_TEMPLATE_ID } from '@/lib/om-wet-templates';

const NUMBER = 'MCI\u2013TRT-9999997\u2013E2E CLIENT\u2013SITE RO\u2013OMM\u2013REV0.1';

function memoryStore(seed: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(seed));
  return {
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

function row(over: Partial<DocumentRegisterEntry> = {}): DocumentRegisterEntry {
  return {
    id: 'r1',
    documentNumber: NUMBER,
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

/** The context the builder starts with after the register row's O&M button (no ?doc= on the URL). */
function bootAfterRegisterOm(store: ReturnType<typeof memoryStore>, saved?: Parameters<typeof registerOmContext>[1]) {
  const entry = row();
  expect(writeLaunchContext(entry.documentNumber, registerOmContext(entry, saved), store)).toBe(true);
  const boot = readBootContext('', store);
  expect(boot?.launched).toBe(true);
  // The stored launch context itself carries no Master/Working label.
  expect(boot!.ctx).not.toHaveProperty('manualStatus');
  return normalizeContext(boot!.ctx as Record<string, unknown>)!;
}

/** What another unnumbered Master template left as the last-opened context in this browser. */
const STALE_MASTER = JSON.stringify({
  documentNumber: 'UNNUMBERED-zzzzzzzzzzzzzzzzzzzz',
  num: 'UNNUMBERED-zzzzzzzzzzzzzzzzzzzz',
  projectType: 'PS',
  psTemplateId: 'ps-go-by',
  manualStatus: 'Master',
  client: '',
  description: '',
  projectNumber: '',
  docType: 'OMM',
});

describe('register O&M button fills the book from its row', () => {
  it('starts numbered with the row number, client, description and project number, as Working, on the RO Template', () => {
    const ctx = bootAfterRegisterOm(memoryStore({ mci_om_context: STALE_MASTER }));
    expect(ctx.documentNumber).toBe(NUMBER);
    expect(isPlaceholderDocNumber(ctx.documentNumber)).toBe(false);
    expect(ctx.client).toBe('E2E CLIENT');
    expect(ctx.description).toBe('SITE RO');
    expect(ctx.projectNumber).toBe('9999997');
    expect(ctx.manualStatus).toBeUndefined();
    expect(manualStatusOf(ctx)).not.toBe('Master');
    expect(ctx.projectType).toBe('TRT');
    expect(ctx.wetTemplateId).toBe(NEW_BOOK_WET_TEMPLATE_ID);
    expect(ctx.psTemplateId).toBeUndefined();
  });

  it('does not take Master, Unnumbered or blank fields from a saved book that was copied from a Master template', () => {
    const ctx = bootAfterRegisterOm(memoryStore({ mci_om_context: STALE_MASTER }), {
      status: 'exists',
      ctx: {
        documentNumber: 'UNNUMBERED-zzzzzzzzzzzzzzzzzzzz',
        manualStatus: 'Master',
        client: '',
        description: '',
        projectNumber: '',
        projectType: 'TRT',
        wetTemplateId: 'plh-goby',
      },
    });
    expect(ctx.documentNumber).toBe(NUMBER);
    expect(ctx.client).toBe('E2E CLIENT');
    expect(ctx.description).toBe('SITE RO');
    expect(ctx.projectNumber).toBe('9999997');
    expect(ctx.manualStatus).toBeUndefined();
    expect(manualStatusOf(ctx)).not.toBe('Master');
    expect(ctx.wetTemplateId).toBe('plh-goby');
  });
});
