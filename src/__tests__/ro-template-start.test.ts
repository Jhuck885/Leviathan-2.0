// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { documentNumber: string };
const db = vi.hoisted(() => ({ rows: new Map<string, Row>(), register: [] as string[] }));
// Only the owner starts unnumbered manuals. The address is filled from OWNER_EMAIL after imports.
const sessionUser = vi.hoisted(() => ({ email: '' }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: sessionUser.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => false,
  saveDraftToDrive: async () => null,
  deleteDraftFromDrive: async () => null,
  findDraftFileId: async () => null,
  loadDraftFromDrive: async () => null,
  listDraftsFromDrive: async () => [],
}));
vi.mock('@/lib/prisma', () => {
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) => db.rows.get(where.documentNumber) ?? null,
    create: async ({ data }: { data: Row }) => {
      const now = new Date();
      const row = { id: 'r' + db.rows.size, createdAt: now, updatedAt: now, ...data };
      db.rows.set(String(data.documentNumber), row);
      return row;
    },
    upsert: async ({ where, create, update }: { where: { documentNumber: string }; create: Row; update: Row }) => {
      const prev = db.rows.get(where.documentNumber);
      const row = prev ? { ...prev, ...update, updatedAt: new Date() } : { id: 'r' + db.rows.size, createdAt: new Date(), updatedAt: new Date(), ...create };
      db.rows.set(where.documentNumber, row as Row);
      return row;
    },
    findMany: async () => [...db.rows.values()],
    deleteMany: async () => ({ count: 0 }),
  };
  return {
    isDatabaseConfigured: () => true,
    prisma: {
      omManualDraft,
      $queryRaw: async () => [],
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ omManualDraft }),
    },
  };
});
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () =>
    new Proxy({}, { get: (_t, name) => async () => { db.register.push(String(name)); return null; } }),
}));

import { POST as SAVE } from '@/app/api/drafts/route';
import { GET as LOAD } from '@/app/api/drafts/[documentNumber]/route';
import { NewUnnumberedManual } from '@/components/NewUnnumberedManual';
import { OWNER_EMAIL } from '@/lib/owner';
import { SessionEmailContext } from '@/lib/session-email-context';
import { WET_PICKER_OPTIONS, NEW_BOOK_WET_TEMPLATE_ID, DEFAULT_WET_TEMPLATE_ID, isWetTemplateId } from '@/lib/om-wet-templates';
import { getOmTemplate, ftxOmTemplate } from '@/lib/om-template';
import { loadRoTemplate, roTemplateDraft } from '@/lib/om-ro-template';
import { persistUnnumberedStart, unnumberedStartDraft } from '@/lib/om-unnumbered-launch';
import { unnumberedStartChoice } from '@/lib/om-unnumbered-start';
import { normalizeContext } from '@/lib/om-builder-model';
import { brandProjectType } from '@/lib/om-brand-resolve';
import { brandHeaderLogoDataUrl, brandLogoDataUrl } from '@/lib/brand-logos';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { renderCoverPageHtml } from '@/lib/om-front-matter';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { atRevisionDate } from './fixtures/revision-date';
import raw from '@/lib/om-presets/wet-ro-template.json';

sessionUser.email = OWNER_EMAIL;

const KEY = 'UNNUMBERED-ro99999970000000000000'.slice(0, 31);
const WET_COVER = brandLogoDataUrl('TRT');
const WET_HEADER = brandHeaderLogoDataUrl('TRT');
const FTX_COVER = brandLogoDataUrl('PS');
type Custom = { id: string; sectionNum: string; title: string; content?: string };

const sameOrigin = async (req: Request) => SAVE(req as unknown as NextRequest);
async function postViaRoute(draft: Record<string, unknown>) {
  const res = await sameOrigin(new Request('http://localhost/api/drafts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) }));
  const data = await res.json();
  return res.ok && data.ok ? { ok: true } : { ok: false, error: data.error };
}
const openLink = (n: string) => LOAD({} as NextRequest, { params: Promise.resolve({ documentNumber: encodeURIComponent(n) }) });

beforeEach(() => {
  db.rows.clear();
  db.register.length = 0;
  localStorage.clear();
});

describe('the RO Template preset', () => {
  const customs = Object.values(raw.customSections as Record<string, Custom[]>).flat();
  const blob = JSON.stringify({ ...raw, cover: { ...raw.cover, systemImageDataUrl: '' } });

  it('is an official WET template, offered first and as the new-book default', () => {
    expect(isWetTemplateId('ro-template')).toBe(true);
    expect(WET_PICKER_OPTIONS.map((o) => o.id)).toEqual(['ro-template']);
    expect(NEW_BOOK_WET_TEMPLATE_ID).toBe('ro-template');
    expect(DEFAULT_WET_TEMPLATE_ID).toBe('plh-goby');
    const tpl = getOmTemplate('TRT', { wetTemplateId: 'ro-template' });
    expect(tpl.brand).toBe('wet');
    expect(tpl.wetTemplateId).toBe('ro-template');
    expect(tpl.fixed).toEqual(ftxOmTemplate().fixed);
  });

  it('carries the RO outline and all 23 chapter-2 spec tables', () => {
    const titles = customs.map((c) => c.title);
    for (const t of ['System Description', 'Reverse Osmosis Membranes', 'Energy Recovery Pressure Exchanger', 'Nanofiltration System Description', 'UF System Description', 'RO Maintenance Schedule', 'Troubleshooting Guide', 'APPENDICES']) {
      expect(titles).toContain(t);
    }
    const ch2 = (raw.customSections as Record<string, Custom[]>)['2'];
    const media = raw.mediaMap as Record<string, { tables?: unknown[] }>;
    expect(ch2.reduce((n, c) => n + (media[c.id]?.tables?.length || 0), 0)).toBe(23);
  });

  it('drops the six PS tables and fixes the cover', () => {
    const tableTitles = Object.values(raw.mediaMap as Record<string, { tables?: { title?: string }[] }>)
      .flatMap((m) => m.tables || [])
      .map((t) => t.title || '');
    const dropped = [
      'Table 1-1 – Variable Speed Pump Station Overview',
      'Table 3-1 – MPC Start Up Operations',
      'Table 3-2 – Door Switch Operation Description',
      'Table 4-1 – Maintenance Schedule',
      'Table 4-2 – Maintenance Type Definitions',
      'Table 5-1 – Troubleshooting Common Faults',
    ];
    expect(tableTitles.filter((x) => dropped.includes(x))).toEqual([]);
    // The WET tables that replace them stay.
    expect(tableTitles).toContain('Table 3-1 VTMS Installation Requirements');
    expect(raw.cover.bannerTitle).toBe('OPERATIONS & MAINTENANCE MANUAL');
    expect(raw.cover.projectTitle).toBe('');
    expect(blob).not.toContain('mAINTENANCE');
  });

  it('holds no job values from the source book', () => {
    for (const s of ['80,640', '36,729', 'PX-Q300', 'MSD-13001', '40L30-3', 'Memstar', 'Pentair', 'Amiad', '18,720', 'MSTR TMPL', '215–260']) {
      expect(blob).not.toContain(s);
    }
  });
});

describe('No number yet card', () => {
  it('has no Master choice and no Master/Working label text', () => {
    const html = renderToStaticMarkup(
      createElement(SessionEmailContext.Provider, { value: OWNER_EMAIL }, createElement(NewUnnumberedManual))
    );
    expect(html).toContain('Start');
    expect(html).not.toMatch(/Master/);
    expect(html).not.toContain('aria-label="Manual label"');
  });

  it('TRT defaults to the RO Template', () => {
    expect(unnumberedStartChoice('TRT', NEW_BOOK_WET_TEMPLATE_ID, '')).toEqual({ projectType: 'TRT', wetTemplateId: 'ro-template' });
  });
});

describe('Start stores the book before the builder opens', () => {
  const choice = { projectType: 'TRT' as const, wetTemplateId: 'ro-template' };

  it('a WET start is a Working RO book on the server that opens by link, with no register write', async () => {
    expect((await openLink(KEY)).status).toBe(404);
    const res = await persistUnnumberedStart(choice, { newKey: () => KEY, seedRo: async (n, c) => roTemplateDraft(n, c, await loadRoTemplate()), post: postViaRoute });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.ctx).toMatchObject({ documentNumber: KEY, projectType: 'TRT', wetTemplateId: 'ro-template', manualStatus: 'Working', docType: 'OMM' });

    const link = await openLink(KEY);
    expect(link.status).toBe(200);
    const { draft } = await link.json();
    expect(draft.ctx.manualStatus).toBe('Working');
    expect(draft.ctx.wetTemplateId).toBe('ro-template');
    expect(draft.revisionRows).toEqual([]);
    const titles = Object.values(draft.customSections as Record<string, Custom[]>).flat().map((c) => c.title);
    expect(titles).toContain('Reverse Osmosis Membranes');
    expect(draft.cover.bannerTitle).toBe('OPERATIONS & MAINTENANCE MANUAL');
    expect(db.register.filter((n) => n !== 'getByDocumentNumber')).toEqual([]);
  });

  it('PS and CP starts are stored too (context only)', async () => {
    const seedRo = vi.fn();
    for (const [i, c] of [{ projectType: 'PS' as const, psTemplateId: 'ps-go-by' }, { projectType: 'CP' as const, psTemplateId: 'cp-vms-omm' }].entries()) {
      const n = KEY.slice(0, -1) + i;
      const res = await persistUnnumberedStart(c, { newKey: () => n, seedRo, post: postViaRoute });
      expect(res.ok).toBe(true);
      const { draft } = await (await openLink(n)).json();
      expect(draft.ctx).toMatchObject({ ...c, manualStatus: 'Working' });
    }
    expect(seedRo).not.toHaveBeenCalled();
  });

  it('does not open the builder when the store fails', async () => {
    const res = await persistUnnumberedStart(choice, { newKey: () => KEY, seedRo: async (n, c) => ({ documentNumber: n, ctx: c }), post: async () => ({ ok: false, error: 'down' }) });
    expect(res).toEqual({ ok: false, error: 'down' });
    const bad = await persistUnnumberedStart(choice, { newKey: () => KEY, seedRo: async () => { throw new Error('x'); }, post: vi.fn() });
    expect(bad.ok).toBe(false);
  });

  it('the start draft always says Working', async () => {
    const d = await unnumberedStartDraft({ documentNumber: KEY, projectType: 'PS', psTemplateId: 'ps-go-by', manualStatus: 'Working' }, vi.fn());
    expect((d.ctx as Record<string, unknown>).manualStatus).toBe('Working');
  });
});

describe('a Start-created RO book prints as WET with its RO sections', () => {
  async function printRo() {
    const snap = await loadRoTemplate();
    const draft = roTemplateDraft(KEY, { documentNumber: KEY, projectType: 'TRT', wetTemplateId: 'ro-template', docType: 'OMM', manualStatus: 'Working' }, snap);
    const ctx = normalizeContext(draft.ctx as Record<string, unknown>)!;
    expect(ctx.manualStatus).toBe('Working');
    expect(brandProjectType(ctx)).toBe('TRT');
    const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, documentNumber: KEY });
    const html = atRevisionDate(() =>
      buildOmDocumentHtml({
        ctx,
        cover: draft.cover as never,
        revisionRows: [],
        fields: initialOmFields(ctx as never, draft.fields as Record<string, string>),
        fixed: tpl.fixed,
        customSections: draft.customSections as never,
        mediaMap: initialOmMedia(ctx.projectType, draft.mediaMap as never, false, ctx.psTemplateId, ctx.wetTemplateId, ctx.docType, KEY),
        sectionOverrides: { ...emptySectionOverrides(), ...(draft.sectionOverrides as object) } as never,
      })
    );
    return { draft, ctx, html };
  }

  it('WET logos, RO chapters, fixed banner, none of the dropped PS tables', async () => {
    const { draft, ctx, html } = await printRo();
    expect(renderCoverPageHtml(ctx, draft.cover as never)).toContain(`src="${WET_COVER}"`);
    expect(html).toContain(`src="${WET_HEADER}"`);
    expect(html).not.toContain(`src="${FTX_COVER}"`);
    expect(html).toContain('OPERATIONS &amp; MAINTENANCE MANUAL');
    expect(html).not.toMatch(/mAINTENANCE/);
    for (const t of ['Reverse Osmosis Membranes', 'Energy Recovery Pressure Exchanger', 'RO Maintenance Schedule']) expect(html).toContain(t);
    // The PS tables are gone.
    expect(html).not.toContain('Variable Speed Pump Station Overview');
    // No WET stock PM table or WET indexes were added on top of the template's own tables.
    const media = initialOmMedia('TRT', draft.mediaMap as never, false, undefined, 'ro-template', 'OMM', KEY);
    expect(media.s5_3).toBeUndefined();
    expect(Object.keys(media).sort()).toEqual(Object.keys(draft.mediaMap as object).sort());
  });

  it('the FTX pump-station text is hidden, not deleted, and no dropped table is cited', async () => {
    const { draft, html } = await printRo();
    const text = html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
    for (const t of ['Pump Station', 'Table 4-1', 'Table 4-2', 'MPC Start', 'Flowtronex', 'Turf']) expect(text).not.toContain(t);
    // Only the VTMS table is called Table 3-1 now.
    expect(text.match(/Table 3-1\b/g)).toHaveLength(1);
    expect(text).toContain('VTMS Installation Requirements');
    expect(html).not.toContain('om-xref-missing');
    // The writer can restore the hidden sections: their text and tables are still in the book.
    const hidden = (draft.sectionOverrides as { hidden: string[] }).hidden;
    for (const id of ['s1_5', 's2', 's3_1', 's4_5', 's5_1', 's6', 's11']) expect(hidden).toContain(id);
    expect((draft.fields as Record<string, string>).s1_5).toContain('pump station');
    expect((draft.mediaMap as Record<string, unknown>).s6).toBeDefined();
    // The WET RO chapters stay visible, numbered 1-13.
    for (const h of ['Section 1.3.8 Chemical Safety', 'Section 2.0 System Description', 'Section 3.7 Vibration and Temperature Monitoring System', 'Section 13.0 APPENDICES'])
      expect(text).toContain(h);
    // Snapshot typo fixes.
    for (const t of ['Mechancial', 'Recovery ration', 'C{b}heck']) expect(JSON.stringify(draft)).not.toContain(t);
    expect(text.match(/Temperature change/g)).toHaveLength(1);
  });
});
