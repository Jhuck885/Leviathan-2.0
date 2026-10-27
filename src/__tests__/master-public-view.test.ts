import { describe, expect, it } from 'vitest';
import {
  formatPublishedOnYmd,
  masterPublicSummary,
  masterPublicView,
  publishedOnYmd,
} from '@/lib/master-public-view';
import { bookRole } from '@/lib/om-book-role';

const MASTER = 'UNNUMBERED-pr3publicview01';
const book = {
  documentNumber: MASTER,
  updatedAt: '2026-10-27T18:30:00.000Z', // 1:30 PM CT
  savedAt: '2026-10-27T18:30:00.000Z',
  createdAt: '2026-10-01T12:00:00.000Z',
  createdBy: 'jhuckabee@motorcontrols.com',
  updatedBy: 'jhuckabee@motorcontrols.com',
  fields: { '1.0': 'body' },
  customSections: {},
  mediaMap: {},
  cover: { projectTitle: 'secret job' },
  revisionRows: [],
  sectionOverrides: { hidden: [], titles: {}, numbers: {} },
  ctx: {
    documentNumber: MASTER,
    manualStatus: 'Master',
    masterName: 'Public View Master',
    masterDivision: 'PS',
    masterOf: 'UNNUMBERED-workingsecret',
    workingOf: '',
    publishedAt: '2026-10-27T18:30:00.000Z',
    ownerEmail: 'jhuckabee@motorcontrols.com',
    projectType: 'PS',
    client: 'Acme',
    description: 'Hidden job',
    fromMaster: 'should-strip',
  },
  status: 'draft',
};

describe('masterPublicView', () => {
  it('sends role/name/publishedOn and book content; strips identity and link secrets', () => {
    const v = masterPublicView(book);
    expect(v.role).toBe('master');
    expect(v.documentNumber).toBe(MASTER);
    expect(v.name).toMatch(/Public View Master/);
    expect(v.division).toBe('PS');
    expect(v.publishedOn).toBe(publishedOnYmd(book.updatedAt));
    expect(v.publishedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(v.fields).toEqual(book.fields);
    expect(v.ctx.manualStatus).toBeUndefined();
    expect(v.ctx.masterOf).toBeUndefined();
    expect(v.ctx.ownerEmail).toBeUndefined();
    expect(v.ctx.fromMaster).toBeUndefined();
    expect((v as { createdBy?: unknown }).createdBy).toBeUndefined();
    expect((v as { updatedAt?: unknown }).updatedAt).toBeUndefined();
    expect(bookRole(MASTER, v)).toBe('master');
  });
  it('does not invent masterName from the display title when the owner left it blank', () => {
    const v = masterPublicView({
      ...book,
      ctx: { ...book.ctx, masterName: '' },
    });
    expect(v.ctx.masterName).toBeUndefined();
    expect(v.name).toMatch(/\(unnamed\)/);
  });


  it('list summary hides Create-document name until owner sets masterName', () => {
    const unnamed = masterPublicSummary({
      documentNumber: MASTER,
      updatedAt: book.updatedAt,
      projectType: 'PS',
      ctx: { manualStatus: 'Master', projectType: 'PS' },
    });
    expect(unnamed.masterName).toBe('');
    expect(unnamed.role).toBe('master');
    expect(unnamed.publishedOn).toBeTruthy();
    expect(unnamed.createdBy).toBeNull();
    expect(formatPublishedOnYmd(unnamed.publishedOn)).toMatch(/Oct/);
  });
});
