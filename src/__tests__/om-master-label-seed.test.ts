// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyDraftToState, normalizeContext, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { copyContext } from '@/lib/om-copy-reset';
import { saveUserTemplate, seedDraftFromUserTemplate } from '@/lib/om-user-templates';
import { manualStatusFields, renumberManualStatus } from '@/lib/om-unnumbered';

// VERT's rule: a new book is Working, never Master. Only the same book on a new number keeps Master.
const U = 'UNNUMBERED-abcdefghij0123456789';
const MASTER = 'MCI-PS-9999997-E2E-MASTER-OMM-REV0';
const NEW = 'MCI-PS-9999997-E2E-NEWJOB-OMM-REV0';
const masterCtx = { documentNumber: MASTER, projectType: 'PS', docType: 'OMM', manualStatus: 'Master', masterNumber: MASTER };
const unnumberedMasterCtx = { documentNumber: U, projectType: 'PS', docType: 'OMM', manualStatus: 'Master' };

/** Open `draft` under `ctx` the way the builder does, and return the context it sets. */
function opened(raw: Record<string, unknown>, draft: LoadedDraft | null): OmBuilderContext {
  let out: OmBuilderContext | null = null;
  applyDraftToState(normalizeContext(raw)!, draft, {
    setFields: () => {}, setMediaMap: () => {}, setCustomSections: () => {}, setCover: () => {},
    setRevisionRows: () => {}, setSectionOverrides: () => {},
    setCtx: (v) => { out = v; },
  });
  return out!;
}

const noLabel = (ctx: Record<string, unknown> | OmBuilderContext) => {
  expect((ctx as Record<string, unknown>).manualStatus).toBeUndefined();
  expect((ctx as Record<string, unknown>).masterNumber).toBeUndefined();
};

beforeEach(() => localStorage.clear());

describe('a book seeded from a Master never comes out a Master', () => {
  for (const [name, source] of [['numbered master', masterCtx], ['unnumbered master', unnumberedMasterCtx]] as const) {
    it(`template / launch seed from a ${name}: normalize and apply on the new number drop the label`, () => {
      const seeded = { ...source, documentNumber: NEW, num: NEW };
      noLabel(normalizeContext(seeded)!);
      // Opened by key only, with the Master's context saved in the seeded draft.
      noLabel(opened({ documentNumber: NEW, projectType: 'PS', docType: 'OMM' }, { fields: { s1_1: 'x' }, ctx: { ...source } }));
      noLabel(opened(seeded, { fields: { s1_1: 'x' }, ctx: seeded }));
    });

    it(`copyContext from a ${name} drops the label`, () => {
      noLabel(copyContext(source, NEW));
      noLabel(copyContext(source, 'UNNUMBERED-zzzzzzzzzzzzzzzzzzzz'));
    });

    it(`user template seeded with a ${name}'s context: stored draft and the opened book have no label`, () => {
      const draft = seedDraftFromUserTemplate(NEW, { ...source, documentNumber: NEW }, {
        id: 'user:t1', name: 'From master', hint: '', division: 'PS', kind: 'OMM', ownerEmail: 'a@b.c', createdAt: '', baseTemplateId: '',
        snapshot: { fields: { s1_1: 'x' }, customSections: {}, sectionOverrides: {}, mediaMap: {} },
      });
      noLabel(draft.ctx as Record<string, unknown>);
      noLabel(JSON.parse(localStorage.getItem('mci_om_draft_' + NEW)!).ctx);
      noLabel(opened({ ...source, documentNumber: NEW }, draft as LoadedDraft));
    });
  }

  it('a user template captured from a Master carries no label, and a book seeded from it is not a Master', () => {
    const row = saveUserTemplate({
      name: 'Captured', division: 'PS', ownerEmail: 'a@b.c', fields: { s1_1: 'Master text' }, customSections: {}, sectionOverrides: {},
    });
    expect(JSON.stringify(row)).not.toMatch(/manualStatus|masterNumber|"Master"/);
    const draft = seedDraftFromUserTemplate(NEW, { ...masterCtx, documentNumber: NEW }, row);
    noLabel(opened({ ...masterCtx, documentNumber: NEW }, draft as LoadedDraft));
  });

  it('a Master label with no number mark (legacy or copied) is not a Master on a numbered book', () => {
    noLabel(normalizeContext({ documentNumber: NEW, manualStatus: 'Master' })!);
    noLabel(opened({ documentNumber: NEW }, { ctx: { documentNumber: NEW, manualStatus: 'Master' } }));
  });
});

describe('the renumber path keeps Master', () => {
  it('Assign: an unnumbered Master given a number stays the Master on reopen', () => {
    const ctx: Record<string, unknown> = { ...unnumberedMasterCtx };
    renumberManualStatus(ctx, U, MASTER);
    expect(ctx).toMatchObject({ manualStatus: 'Master', masterNumber: MASTER });
    const reopened = { ...ctx, documentNumber: MASTER };
    expect(normalizeContext(reopened)).toMatchObject({ manualStatus: 'Master', masterNumber: MASTER });
    expect(opened({ documentNumber: MASTER }, { ctx: reopened })).toMatchObject({ manualStatus: 'Master', masterNumber: MASTER });
  });

  it('Change #: a numbered Master corrected to another number stays the Master there', () => {
    const ctx: Record<string, unknown> = { ...masterCtx };
    renumberManualStatus(ctx, MASTER, NEW);
    expect(ctx).toMatchObject({ manualStatus: 'Master', masterNumber: NEW });
    expect(opened({ ...ctx, documentNumber: NEW }, { ctx: { ...ctx, documentNumber: NEW } })).toMatchObject({ manualStatus: 'Master', masterNumber: NEW });
  });

  it('Working is dropped on Assign; an unnumbered label stays unnumbered', () => {
    const working: Record<string, unknown> = { documentNumber: U, manualStatus: 'Working' };
    renumberManualStatus(working, U, NEW);
    noLabel(working);
    const same: Record<string, unknown> = { documentNumber: U, manualStatus: 'Working' };
    renumberManualStatus(same, U, U);
    expect(same).toEqual({ documentNumber: U, manualStatus: 'Working' });
  });

  it('the dialog and context bar take the label only from the book stored under the new number', () => {
    // Assign / Change #: the server's moved book carries Master marked with the new number.
    expect(manualStatusFields({ manualStatus: 'Master', masterNumber: NEW }, NEW)).toEqual({ manualStatus: 'Master', masterNumber: NEW });
    // A copy or new revision of a Master: the server copy has no label (or still the source mark).
    expect(manualStatusFields({}, NEW)).toEqual({});
    expect(manualStatusFields({ manualStatus: 'Master', masterNumber: MASTER }, NEW)).toEqual({});
  });
});
