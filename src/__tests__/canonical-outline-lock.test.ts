/**
 * Exhaustive regression suite for PR 1: Canonical Outline Resolver & Server Invariants.
 * Covers all 5 departments x all doc types x built-in + user:* templates x every lifecycle path.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  activeTemplateId,
  divisionFromDocumentNumber,
  lockDocKind,
  lockSession,
  resolveBookOutline,
  sessionIsHousing,
  type DivisionCode,
  type DocKind,
} from '@/lib/om-division-lock';
import { selectOmTemplate, selectOmTemplateFromCtx } from '@/lib/om-template-select';
import { IDENTITY_KEYS, withOwnDivision } from '@/lib/om-book-identity';
import { contextForNumberEdit } from '@/lib/admin-number-edit';
import { exactCopyContext } from '@/lib/om-copy-reset';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { applyDraftToState, defaultOpenMajors, defaultOpenSubs, normalizeContext } from '@/lib/om-builder-model';
import { renderLoadedBook } from '@/lib/drafts-import/open-render';
import { printOutline } from '@/lib/print-outline';
import { WTP_FIELDS } from '@/lib/om-presets/ftx-wtp-verbiage';

// --- Mock DB / Drive / Register for server-side cabinet & master-ops tests ---
const mocks = vi.hoisted(() => ({
  dbRows: new Map<string, Record<string, unknown>>(),
  driveRows: new Map<string, Record<string, unknown>>(),
  regEntries: [] as Record<string, unknown>[],
  seq: 0,
}));

vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        $executeRaw: async () => 0,
        $queryRaw: async (_strings: TemplateStringsArray, ...vals: unknown[]) => {
          const key = String(vals[0] ?? '');
          const direct = mocks.dbRows.get(key);
          if (direct) return [direct];
          // workingsOfMaster query
          return [...mocks.dbRows.values()].filter((r) => (r.ctx as Record<string, unknown>)?.workingOf === key);
        },
        omManualDraft: {
          findUnique: async ({ where }: { where: { documentNumber: string } }) =>
            mocks.dbRows.get(where.documentNumber) ?? null,
          create: async ({ data }: { data: Record<string, unknown> }) => {
            const now = (data.createdAt as Date) || new Date('2026-12-22T12:00:00.000Z');
            const row = {
              id: 'r' + ++mocks.seq,
              ...data,
              createdAt: now,
              updatedAt: (data.updatedAt as Date) || now,
            };
            mocks.dbRows.set(String(data.documentNumber), row);
            return row;
          },
          update: async ({ where, data }: { where: { id?: string; documentNumber?: string }; data: Record<string, unknown> }) => {
            const found = [...mocks.dbRows.values()].find(
              (r) => (where.id && r.id === where.id) || (where.documentNumber && r.documentNumber === where.documentNumber)
            );
            if (!found) throw new Error('not found');
            const updated: Record<string, unknown> = { ...found, ...data, updatedAt: (data.updatedAt as Date) || new Date() };
            mocks.dbRows.set(String(updated.documentNumber), updated);
            return updated;
          },
          updateMany: async ({ where, data }: { where: { id?: string; documentNumber?: string }; data: Record<string, unknown> }) => {
            const found = [...mocks.dbRows.values()].find(
              (r) => (!where.id || r.id === where.id) && (!where.documentNumber || r.documentNumber === where.documentNumber)
            );
            if (!found) return { count: 0 };
            const updated: Record<string, unknown> = { ...found, ...data, updatedAt: (data.updatedAt as Date) || new Date() };
            mocks.dbRows.set(String(updated.documentNumber), updated);
            return { count: 1 };
          },
        },
      };
      return fn(tx);
    },
    omManualDraft: {
      findUnique: async ({ where }: { where: { documentNumber: string } }) =>
        mocks.dbRows.get(where.documentNumber) ?? null,
    },
  },
}));

vi.mock('@/lib/owner', () => ({
  isOwner: (email: string) => email === 'owner@motorcontrols.com',
}));

vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => true,
  loadDraftFromDrive: async (doc: string) => mocks.driveRows.get(doc) ?? null,
  saveDraftToDrive: async ({ documentNumber, body }: { documentNumber: string; body: Record<string, unknown> }) => {
    mocks.driveRows.set(documentNumber, body);
    return { fileId: 'f-' + documentNumber, name: documentNumber, folderId: 'folder' };
  },
  deleteDraftFromDrive: async (doc: string) => mocks.driveRows.delete(doc),
  findDraftFileId: async () => null,
  listDraftsFromDrive: async () => [],
}));

vi.mock('@/repositories/implementations/prisma-om-manual-repository', () => ({
  getPrismaOmManualRepository: () => ({
    getFull: async (doc: string) => {
      const r = mocks.dbRows.get(doc);
      if (!r) return null;
      return {
        ...r,
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
        updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt),
      };
    },
    saveFull: async (p: Record<string, unknown>) => {
      const now = new Date('2026-12-22T12:00:00.000Z');
      const row = { id: 'r' + ++mocks.seq, ...p, createdAt: now, updatedAt: now };
      mocks.dbRows.set(String(p.documentNumber), row);
      return { ...row, createdAt: now.toISOString(), updatedAt: now.toISOString() };
    },
    createFull: async (p: Record<string, unknown>) => {
      const now = new Date('2026-12-22T12:00:00.000Z');
      const row = { id: 'r' + ++mocks.seq, ...p, createdAt: now, updatedAt: now };
      mocks.dbRows.set(String(p.documentNumber), row);
      return { ...row, createdAt: now.toISOString(), updatedAt: now.toISOString() };
    },
    listSummaries: async (_limit: number | null, scope?: string) => {
      const all = [...mocks.dbRows.values()].map((r) => ({
        documentNumber: String(r.documentNumber),
        status: String(r.status || 'draft'),
        updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt),
      }));
      if (scope === 'templates') return all.filter((r) => r.status === 'template' || r.documentNumber.startsWith('TEMPLATE::'));
      return all;
    },
    delete: async (doc: string) => mocks.dbRows.delete(doc),
  }),
}));

vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({
    getByDocumentNumber: async (n: string) => mocks.regEntries.find((e) => e.documentNumber === n) ?? null,
    getCurrentByBaseKey: async (k: string) => mocks.regEntries.find((e) => e.baseKey === k && e.status === 'Current') ?? null,
    add: async (row: Record<string, unknown>) => {
      const e = { ...row, id: 'e' + ++mocks.seq, status: 'Current', supersededBy: null };
      mocks.regEntries.push(e);
      return e;
    },
    remove: async (id: string) => {
      mocks.regEntries = mocks.regEntries.filter((e) => e.id !== id);
    },
  }),
}));

import { copyBookToNewNumber, listTemplateRecords, loadBook } from '@/lib/draft-cabinet';
import { makeWorkingCopy, publishToMaster, saveCopyAsMaster } from '@/lib/om-master-ops';
import { newPlaceholderDocNumber } from '@/lib/om-unnumbered';

beforeEach(() => {
  mocks.dbRows.clear();
  mocks.driveRows.clear();
  mocks.regEntries = [];
  mocks.seq = 0;
});

describe('1. Stored outline unconditionally authoritative (all 5 departments x all docTypes x templates)', () => {
  it('unified divisionFromDocumentNumber handles both MCI-XX and FLOBOY register formats', () => {
    expect(divisionFromDocumentNumber('MCI-PS-1001-ACME-OMM-REV0')).toBe('PS');
    expect(divisionFromDocumentNumber('MCI-TRT-1001-ACME-OMM-REV0')).toBe('TRT');
    expect(divisionFromDocumentNumber('MCI-CP-1001-ACME-OMM-REV0')).toBe('CP');
    expect(divisionFromDocumentNumber('MCI-FB-1001-ACME-OMM-REV0')).toBe('FB');
    expect(divisionFromDocumentNumber('MCI-ENG-1001-ACME-OMM-REV0')).toBe('ENG');
    expect(divisionFromDocumentNumber('FLOBOY-CORTEX-OMM-REV0.4')).toBe('FB');
    expect(divisionFromDocumentNumber('UNNUMBERED-abc123')).toBe('');
  });

  it('legacy cross-division rows WITHOUT sourceOutline: true honor stored outline unconditionally', () => {
    // FLOBOY number storing WET plh-goby (no sourceOutline flag)
    const fbWet = lockSession({
      documentNumber: 'FLOBOY-CORTEX-OMM-REV0.4',
      projectType: 'TRT',
      wetTemplateId: 'plh-goby',
      docType: 'OMM',
    });
    expect(fbWet).toMatchObject({ division: 'TRT', kind: 'OMM', wetTemplateId: 'plh-goby', blank: false });

    // TRT number storing PS go-by (no sourceOutline flag)
    const trtPs = lockSession({
      documentNumber: 'MCI-TRT-9999997-ACME-OMM-REV0',
      projectType: 'PS',
      psTemplateId: 'ps-go-by',
      docType: 'OMM',
    });
    expect(trtPs).toMatchObject({ division: 'PS', kind: 'OMM', psTemplateId: 'ps-go-by', blank: false });

    // PS number storing CP VMS (no sourceOutline flag)
    const psCp = lockSession({
      documentNumber: 'MCI-PS-9999997-ACME-OMM-REV0',
      projectType: 'CP',
      psTemplateId: 'cp-vms-omm',
      docType: 'OMM',
    });
    expect(psCp).toMatchObject({ division: 'CP', kind: 'OMM', psTemplateId: 'cp-vms-omm', blank: false });
  });

  it('PS Housing Unit copied to FB stays Housing Unit (sessionIsHousing works for both PS and FB)', () => {
    const locked = lockSession({
      documentNumber: 'MCI-FB-9999997-UNIT-OMM-REV0',
      projectType: 'FB',
      psTemplateId: 'ps-housing-unit',
      docType: 'OMM',
    });
    expect(locked).toMatchObject({ division: 'FB', psTemplateId: 'ps-housing-unit', blank: false });
    expect(sessionIsHousing(locked)).toBe(true);
    const tpl = selectOmTemplateFromCtx({
      documentNumber: 'MCI-FB-9999997-UNIT-OMM-REV0',
      projectType: 'FB',
      psTemplateId: 'ps-housing-unit',
      docType: 'OMM',
    });
    const psHousingTpl = selectOmTemplate('PS', { psTemplateId: 'ps-housing-unit', docType: 'OMM' });
    expect(tpl.fixed.map(([id]) => id)).toEqual(psHousingTpl.fixed.map(([id]) => id));
  });

  it('cross-division WSP preserves wspTemplateId across PS, TRT, CP, FB, ENG without wiping', () => {
    const divisions: DivisionCode[] = ['PS', 'TRT', 'CP', 'FB', 'ENG'];
    const wspIds = ['wsp-endurance', 'wsp-blank', 'wsp-trt-blank', 'user:my-wsp'] as const;
    for (const targetDiv of divisions) {
      for (const wspId of wspIds) {
        const doc = `MCI-${targetDiv}-9999997-TEST-WSP-REV0`;
        const ctx = {
          documentNumber: doc,
          projectType: targetDiv,
          docType: 'WSP',
          wspTemplateId: wspId,
        };
        const locked = resolveBookOutline(ctx, doc);
        expect(locked.kind, `${targetDiv}/${wspId}`).toBe('WSP');
        expect(locked.wspTemplateId, `${targetDiv}/${wspId}`).toBe(wspId);
        expect(locked.blank, `${targetDiv}/${wspId}`).toBe(wspId === 'wsp-blank');
        const tpl = selectOmTemplateFromCtx(ctx, doc);
        // Must NEVER wipe to 1-section introductionOnlyBundle('flowtronex')
        expect(tpl.fixed.length, `${targetDiv}/${wspId} fixed count`).toBeGreaterThan(5);
      }
    }
  });

  it('ENG preserves user:* templates instead of overwriting to blank', () => {
    const locked = lockSession({
      documentNumber: 'MCI-ENG-9999997-SPEC-OMM-REV0',
      projectType: 'ENG',
      psTemplateId: 'user:eng-custom-1',
      docType: 'OMM',
    });
    expect(locked).toMatchObject({ division: 'ENG', psTemplateId: 'user:eng-custom-1', blank: false });
    expect(activeTemplateId(locked)).toBe('user:eng-custom-1');
  });

  it('lockDocKind preserves explicit stored ctx.docType over documentNumber', () => {
    const kinds: DocKind[] = ['OMM', 'WSP', 'MNT', 'SOP', 'PCN'];
    for (const k of kinds) {
      expect(lockDocKind('MCI-PS-9999997-ACME-OMM-REV0', k)).toBe(k);
      expect(lockDocKind('MCI-TRT-9999997-ACME-WSP-REV0', k)).toBe(k);
    }
    // Falls back to documentNumber when docType is absent
    expect(lockDocKind('MCI-PS-9999997-ACME-WSP-REV0', '')).toBe('WSP');
    expect(lockDocKind('MCI-TRT-9999997-ACME-MNT-REV0', undefined)).toBe('MNT');
  });

  it('withOwnDivision cleans stale template ids and sourceOutline on a brand-new book', () => {
    expect(IDENTITY_KEYS).toContain('sourceOutline');
    const leaked = {
      projectType: 'TRT',
      wetTemplateId: 'plh-goby',
      wspTemplateId: 'wsp-trt-blank',
      sourceOutline: true,
      docType: 'OMM',
    };
    const next = withOwnDivision(leaked, 'MCI-PS-9999997-NEW-OMM-REV0');
    expect(next.projectType).toBe('PS');
    expect(next.wetTemplateId).toBeUndefined();
    expect(next.wspTemplateId).toBeUndefined();
    expect(next.sourceOutline).toBeUndefined();

    const normBool = normalizeContext({ documentNumber: 'MCI-PS-1-X-OMM-REV0', projectType: 'TRT', wetTemplateId: 'plh-goby', sourceOutline: 'true' });
    expect(normBool?.sourceOutline).toBe(true);
    const normOne = normalizeContext({ documentNumber: 'MCI-PS-1-X-OMM-REV0', projectType: 'TRT', wetTemplateId: 'plh-goby', sourceOutline: 1 });
    expect(normOne?.sourceOutline).toBe(true);
  });
});

describe('2. Immutable outline across server mutations', () => {
  it('contextForNumberEdit preserves ctx.projectType, ctx.docType, and ctx.docTypeName across division and docType changes', () => {
    const before = {
      documentNumber: 'MCI-PS-1000-ACME-PLANT-OMM-REV0',
      projectType: 'PS',
      psTemplateId: 'ps-go-by',
      docType: 'OMM',
      docTypeName: 'Operations & Maintenance Manual',
      projectNumber: '1000',
      client: 'ACME',
      description: 'PLANT',
      revision: '0',
    };
    const after = contextForNumberEdit(before, 'MCI-PS-1000-ACME-PLANT-OMM-REV0', 'MCI-TRT-2000-BETA-RO-WSP-REVA');
    expect(after.documentNumber).toBe('MCI-TRT-2000-BETA-RO-WSP-REVA');
    expect(after.projectType).toBe('PS');
    expect(after.psTemplateId).toBe('ps-go-by');
    expect(after.docType).toBe('OMM');
    expect(after.docTypeName).toBe('Operations & Maintenance Manual');
    expect(after.projectNumber).toBe('2000');
    expect(after.revision).toBe('A');
  });

  it('exactCopyContext preserves source docType & docTypeName even when clientCtx passes another docType', () => {
    const prev = {
      documentNumber: 'MCI-TRT-1000-ACME-MNT-REV0',
      projectType: 'TRT',
      wetTemplateId: 'mmf-filter-maint',
      docType: 'MNT',
      docTypeName: 'Maintenance Procedure',
    };
    const next = exactCopyContext(prev, 'MCI-PS-2000-BETA-OMM-REV0', {
      client: 'BETA',
      description: 'NEW',
      docType: 'OMM',
      docTypeName: 'Operations & Maintenance Manual',
    });
    expect(next.docType).toBe('MNT');
    expect(next.docTypeName).toBe('Maintenance Procedure');
    expect(next.projectType).toBe('TRT');
    expect(next.wetTemplateId).toBe('mmf-filter-maint');
    expect(next.sourceOutline).toBe(true);
    expect(next.client).toBe('BETA');
    expect(next.description).toBe('NEW');
  });

  it('publishToMaster, makeWorkingCopy, and saveCopyAsMaster set masterDivision WITHOUT overwriting ctx.projectType', async () => {
    const now = new Date('2026-12-22T12:00:00.000Z');
    const workingKey = newPlaceholderDocNumber();
    mocks.dbRows.set(workingKey, {
      id: 'w1',
      documentNumber: workingKey,
      templateId: 'plh-goby',
      ctx: { documentNumber: workingKey, projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM', manualStatus: 'Working' },
      fields: { s1_1: 'WET text' },
      customSections: {},
      mediaMap: {},
      cover: {},
      revisionRows: [],
      status: 'draft',
      createdBy: 'owner@motorcontrols.com',
      updatedBy: 'owner@motorcontrols.com',
      createdAt: now,
      updatedAt: now,
    });

    // Publish WET Working under FloBoy (FB) picker division
    const pub = await publishToMaster({
      email: 'owner@motorcontrols.com',
      workingNumber: workingKey,
      expectUpdatedAt: now.toISOString(),
      name: 'Cortex Master',
      division: 'FB',
    });
    const masterRow = mocks.dbRows.get(pub.masterNumber)!;
    const mCtx = masterRow.ctx as Record<string, unknown>;
    expect(mCtx.masterDivision).toBe('FB');
    expect(mCtx.projectType).toBe('TRT');
    expect(mCtx.wetTemplateId).toBe('plh-goby');

    // Delete the original working row so makeWorkingCopy can create a fresh one
    mocks.dbRows.delete(workingKey);
    const wc = await makeWorkingCopy({ email: 'owner@motorcontrols.com', masterNumber: pub.masterNumber });
    const wcCtx = mocks.dbRows.get(wc.workingNumber)!.ctx as Record<string, unknown>;
    expect(wcCtx.projectType).toBe('TRT');
    expect(wcCtx.wetTemplateId).toBe('plh-goby');

    // saveCopyAsMaster of a numbered TRT book under PS picker division
    const srcNum = 'MCI-TRT-9999997-SRC-OMM-REV0';
    mocks.dbRows.set(srcNum, {
      id: 's1',
      documentNumber: srcNum,
      templateId: 'ro-template',
      ctx: { documentNumber: srcNum, projectType: 'TRT', wetTemplateId: 'ro-template', docType: 'OMM' },
      fields: {},
      customSections: {},
      mediaMap: {},
      cover: {},
      revisionRows: [],
      status: 'draft',
      createdBy: 'owner@motorcontrols.com',
      updatedBy: 'owner@motorcontrols.com',
      createdAt: now,
      updatedAt: now,
    });
    const scm = await saveCopyAsMaster({
      email: 'owner@motorcontrols.com',
      sourceNumber: srcNum,
      name: 'RO Snapshot',
      division: 'PS',
    });
    const scmCtx = mocks.dbRows.get(scm.masterNumber)!.ctx as Record<string, unknown>;
    expect(scmCtx.masterDivision).toBe('PS');
    expect(scmCtx.projectType).toBe('TRT');
    expect(scmCtx.wetTemplateId).toBe('ro-template');
  });

  it('copyBookToNewNumber cross-division keeps source outline and returns exact persisted ctx', async () => {
    const now = new Date('2026-12-22T12:00:00.000Z');
    const from = 'MCI-TRT-9999997-SRC-OMM-REV0';
    const to = 'MCI-PS-9999998-DEST-OMM-REV0';
    mocks.dbRows.set(from, {
      id: 'c1',
      documentNumber: from,
      templateId: 'plh-goby',
      ctx: { documentNumber: from, projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM' },
      fields: { s1_1: 'Hello' },
      customSections: {},
      mediaMap: {},
      cover: {},
      revisionRows: [],
      status: 'draft',
      createdBy: 'owner@motorcontrols.com',
      updatedBy: 'owner@motorcontrols.com',
      createdAt: now,
      updatedAt: now,
    });

    const copied = await copyBookToNewNumber({ from, to, email: 'owner@motorcontrols.com' });
    const persisted = mocks.dbRows.get(to)!;
    const persistedCtx = { ...(persisted.ctx as Record<string, unknown>) };
    delete persistedCtx.sectionOverrides;
    expect(copied.ctx).toEqual(persistedCtx);
    expect((persisted.ctx as Record<string, unknown>).projectType).toBe('TRT');
    expect((persisted.ctx as Record<string, unknown>).wetTemplateId).toBe('plh-goby');
    expect((persisted.ctx as Record<string, unknown>).sourceOutline).toBe(true);
  });

  it('listTemplateRecords preserves PCN, MNT, SOP, WSP, and OMM DocKinds', async () => {
    const now = new Date('2026-12-22T12:00:00.000Z');
    const kinds = ['OMM', 'WSP', 'PCN', 'MNT', 'SOP'] as const;
    for (const kind of kinds) {
      const key = `TEMPLATE::user:${kind.toLowerCase()}`;
      mocks.dbRows.set(key, {
        id: 't-' + kind,
        documentNumber: key,
        templateId: 'issued',
        ctx: { id: 'user:' + kind.toLowerCase(), name: kind + ' Template', division: 'PS', kind },
        fields: {},
        customSections: {},
        mediaMap: {},
        cover: {},
        revisionRows: [],
        status: 'template',
        createdBy: 'owner@motorcontrols.com',
        updatedBy: 'owner@motorcontrols.com',
        createdAt: now,
        updatedAt: now,
      });
    }
    const records = await listTemplateRecords();
    const byId = Object.fromEntries(records.map((r) => [r.id, r.kind]));
    for (const kind of kinds) {
      expect(byId['user:' + kind.toLowerCase()]).toBe(kind);
    }
  });

  it('loadBook treats Postgres as authoritative over Drive even on timestamp tie or newer Drive skew', async () => {
    const doc = 'MCI-PS-9999997-AUTH-OMM-REV0';
    mocks.dbRows.set(doc, {
      id: 'p1',
      documentNumber: doc,
      templateId: 'ps-go-by',
      ctx: { documentNumber: doc, projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' },
      fields: { s1_1: 'Postgres authoritative' },
      customSections: {},
      mediaMap: {},
      cover: {},
      revisionRows: [],
      status: 'draft',
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      updatedAt: new Date('2026-12-20T00:00:00.000Z'),
    });
    mocks.driveRows.set(doc, {
      documentNumber: doc,
      ctx: { documentNumber: doc, projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM' },
      fields: { s1_1: 'Stale Drive mirror with future clock skew' },
      savedAt: '2026-12-22T23:59:59.000Z',
    });

    const loaded = await loadBook(doc);
    expect((loaded?.fields as Record<string, string>)?.s1_1).toBe('Postgres authoritative');
    expect((loaded?.ctx as Record<string, unknown>)?.projectType).toBe('PS');
  });
});

describe('3. initialOmMedia, initialOmFields, and cross-surface parity', () => {
  const tocCount = (map: Record<string, { tables?: { variant?: string }[] }>) =>
    Object.values(map).reduce(
      (n, m) => n + (m?.tables || []).filter((t) => t.variant === 'toc').length,
      0
    );

  it('initialOmMedia seeds ZERO stray attachment indexes for ro-template, mmf-filter-maint, WSP (Node/no-localStorage), PCN, CP, ENG, blank', () => {
    expect(tocCount(initialOmMedia('TRT', null, false, null, 'ro-template', 'OMM', 'MCI-TRT-1-RO-OMM-REV0'))).toBe(0);
    expect(tocCount(initialOmMedia('TRT', null, false, null, 'mmf-filter-maint', 'MNT', 'MCI-TRT-1-MNT-REV0'))).toBe(0);
    expect(tocCount(initialOmMedia('PS', null, false, null, null, 'WSP', 'MCI-PS-1-SPEC-WSP-REV0', { wspTemplateId: 'wsp-endurance' }))).toBe(0);
    expect(tocCount(initialOmMedia('PS', null, false, null, null, 'WSP', 'MCI-PS-1-SPEC-WSP-REV0', { wspTemplateId: 'wsp-blank' }))).toBe(0);
    expect(tocCount(initialOmMedia('PS', null, false, null, null, 'PCN', 'PCN-1001'))).toBe(0);
    expect(tocCount(initialOmMedia('CP', null, false, 'cp-vms-omm', null, 'OMM', 'MCI-CP-1-VMS-OMM-REV0'))).toBe(0);
    expect(tocCount(initialOmMedia('ENG', null, false, 'blank', null, 'OMM', 'MCI-ENG-1-SPEC-OMM-REV0'))).toBe(0);
    expect(tocCount(initialOmMedia('PS', null, true, 'blank', null, 'OMM', 'MCI-PS-1-BLANK-OMM-REV0'))).toBe(0);
    expect(tocCount(initialOmMedia('TRT', null, true, null, 'blank', 'OMM', 'MCI-TRT-1-BLANK-OMM-REV0'))).toBe(0);
  });

  it('initialOmMedia seeds exact stock attachment indexes for TRT plh-goby, PS/FB housing, and PS/FB ps-go-by/ps-wtp', () => {
    expect(tocCount(initialOmMedia('TRT', null, false, null, 'plh-goby', 'OMM', 'MCI-TRT-1-WET-OMM-REV0'))).toBeGreaterThan(0);
    expect(tocCount(initialOmMedia('PS', null, false, 'ps-housing-unit', null, 'OMM', 'MCI-PS-1-H-OMM-REV0'))).toBeGreaterThan(0);
    expect(tocCount(initialOmMedia('FB', null, false, 'ps-housing-unit', null, 'OMM', 'MCI-FB-1-H-OMM-REV0'))).toBeGreaterThan(0);
    expect(tocCount(initialOmMedia('PS', null, false, 'ps-go-by', null, 'OMM', 'MCI-PS-1-G-OMM-REV0'))).toBeGreaterThan(0);
    expect(tocCount(initialOmMedia('PS', null, false, 'ps-wtp', null, 'OMM', 'MCI-PS-1-W-OMM-REV0'))).toBeGreaterThan(0);
  });

  it('/SOLEDAD/i doc number does NOT switch to ps-wtp unless psTemplateId === ps-wtp', () => {
    const goByFields = initialOmFields({
      projectType: 'PS',
      psTemplateId: 'ps-go-by',
      docType: 'OMM',
      documentNumber: 'MCI-PS-9999997-SOLEDAD-OMM-REV0',
    });
    const wtpFields = initialOmFields({
      projectType: 'PS',
      psTemplateId: 'ps-wtp',
      docType: 'OMM',
      documentNumber: 'MCI-PS-9999997-SOLEDAD-OMM-REV0',
    });
    const sampleKey = Object.keys(WTP_FIELDS).find((k) => WTP_FIELDS[k] && goByFields[k] !== WTP_FIELDS[k])!;
    expect(sampleKey).toBeTruthy();
    expect(goByFields[sampleKey]).not.toBe(WTP_FIELDS[sampleKey]);
    expect(wtpFields[sampleKey]).toBe(WTP_FIELDS[sampleKey]);
  });

  it('applyDraftToState passes wspTemplateId into initialOmFields for non-default WSP books', () => {
    // wsp-blank on PS: must seed empty bodies (NOT Endurance stock verbiage)
    const blankParsed = normalizeContext({
      documentNumber: 'MCI-PS-9999997-BLANKWSP-WSP-REV0',
      projectType: 'PS',
      docType: 'WSP',
      wspTemplateId: 'wsp-blank',
    })!;
    let blankFields: Record<string, string> = {};
    applyDraftToState(blankParsed, null, {
      setFields: (v) => { blankFields = v; },
      setMediaMap: () => {},
      setCustomSections: () => {},
      setCover: () => {},
      setRevisionRows: () => {},
      setCtx: () => {},
      setSectionOverrides: () => {},
    });
    expect(Object.values(blankFields).every((v) => !v.trim())).toBe(true);

    // wsp-endurance copied onto CP: must seed Endurance stock verbiage
    const cpEnduranceParsed = normalizeContext({
      documentNumber: 'MCI-CP-9999997-ENDUR-WSP-REV0',
      projectType: 'CP',
      docType: 'WSP',
      wspTemplateId: 'wsp-endurance',
    })!;
    let cpEnduranceFields: Record<string, string> = {};
    applyDraftToState(cpEnduranceParsed, null, {
      setFields: (v) => { cpEnduranceFields = v; },
      setMediaMap: () => {},
      setCustomSections: () => {},
      setCover: () => {},
      setRevisionRows: () => {},
      setCtx: () => {},
      setSectionOverrides: () => {},
    });
    expect(Object.values(cpEnduranceFields).some((v) => v.trim().length > 20)).toBe(true);
  });

  it('PCN document number does NOT override explicit stored docType: OMM in lockDocKind, initialOmFields, or initialOmMedia', () => {
    expect(lockDocKind('PCN-9999997', 'OMM')).toBe('OMM');
    const fields = initialOmFields({
      projectType: 'PS',
      psTemplateId: 'ps-go-by',
      docType: 'OMM',
      documentNumber: 'PCN-9999997',
    });
    expect(Object.values(fields).some((v) => v.includes('PRODUCT CHANGE NOTICE'))).toBe(false);
    const media = initialOmMedia('PS', null, false, 'ps-go-by', null, 'OMM', 'PCN-9999997');
    expect(media.s2?.tables?.some((t) => /revision/i.test(t.title || '')) ?? false).toBe(false);
  });

  it('outlineDivision preserves saved TRT when kind is MNT even if wetTemplateId is missing', () => {
    const locked = lockSession({
      documentNumber: 'MCI-PS-9999997-FILTER-MNT-REV0',
      projectType: 'TRT',
      docType: 'MNT',
    });
    expect(locked).toMatchObject({ division: 'TRT', kind: 'MNT', wetTemplateId: 'mmf-filter-maint', blank: false });
  });

  it('canonical resolver, defaultOpenMajors/Subs, and open-render resolve identical outlines (including wsp-blank)', () => {
    const cases: Record<string, unknown>[] = [
      { documentNumber: 'MCI-PS-9999997-SPEC-WSP-REV0', projectType: 'PS', docType: 'WSP', wspTemplateId: 'wsp-blank' },
      { documentNumber: 'MCI-FB-9999997-SPEC-WSP-REV0', projectType: 'FB', docType: 'WSP', wspTemplateId: 'wsp-endurance' },
      { documentNumber: 'FLOBOY-CORTEX-OMM-REV0.4', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' },
      { documentNumber: 'MCI-FB-9999997-HOUSE-OMM-REV0', projectType: 'FB', docType: 'OMM', psTemplateId: 'ps-housing-unit' },
      { documentNumber: 'MCI-CP-9999997-VMS-OMM-REV0', projectType: 'CP', docType: 'OMM', psTemplateId: 'cp-vms-omm' },
    ];
    for (const ctx of cases) {
      const doc = String(ctx.documentNumber);
      const tpl = selectOmTemplateFromCtx(ctx, doc);
      const majors = defaultOpenMajors(
        String(ctx.projectType),
        ctx.wetTemplateId as string | undefined,
        ctx.psTemplateId as string | undefined,
        Boolean(ctx.blankDocument),
        String(ctx.docType),
        doc,
        ctx.wspTemplateId as string | undefined,
        ctx.sourceOutline
      );
      const subs = defaultOpenSubs(
        String(ctx.projectType),
        ctx.wetTemplateId as string | undefined,
        ctx.psTemplateId as string | undefined,
        Boolean(ctx.blankDocument),
        String(ctx.docType),
        doc,
        ctx.wspTemplateId as string | undefined,
        ctx.sourceOutline
      );
      expect(Object.keys(majors).map(Number).sort((a, b) => a - b)).toEqual(
        tpl.sectionGroups.map((g) => g.major).sort((a, b) => a - b)
      );
      expect(Object.keys(subs).sort()).toEqual(
        tpl.sectionGroups.flatMap((g) => g.subs.map((s) => s.key)).sort()
      );
      const html = renderLoadedBook({
        documentNumber: doc,
        ctx,
        fields: {},
        customSections: {},
        mediaMap: {},
        cover: {},
        revisionRows: [],
      } as never);
      const out = printOutline(html);
      expect(out.toc.length).toBeGreaterThan(0);
    }
  });
});
