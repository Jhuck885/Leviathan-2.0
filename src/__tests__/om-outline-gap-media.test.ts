/**
 * Outline-gap media absorb: display-only remap; seed remap for new books.
 *
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import {
  absorbOutlineGapMedia,
  applyMediaChangeMaterializingGaps,
  densifiedOwnerFieldId,
  outlineGapMajors,
  remapSeedIndexesOffGaps,
} from '@/lib/om-outline-gap-media';
import { getOmTemplate } from '@/lib/om-template';
import { emptyMedia, type MediaMap } from '@/lib/om-media';
import { initialOmMedia } from '@/lib/om-defaults';
import { createWetS7AttachmentIndex } from '@/lib/om-presets/wet-attachment-index';

const wspCtx = {
  docType: 'WSP',
  documentNumber: 'MCI-TRT-9999997-WSP-REV0',
  wspTemplateId: 'wsp-trt-blank',
};

describe('om-outline-gap-media', () => {
  const tpl = getOmTemplate('TRT', wspCtx as never);

  it('WSP has outline gap at 7; densified owner of shown 7 is Hardware s8', () => {
    expect(outlineGapMajors(tpl)).toContain(7);
    expect(densifiedOwnerFieldId(tpl, 7, {})).toBe('s8');
  });

  it('absorb merges s7 tables into s8 and clears s7 (pure)', () => {
    const stored: MediaMap = {
      s7: { ...emptyMedia(), tables: [createWetS7AttachmentIndex()] },
      s8: { ...emptyMedia(), tables: [{ id: 'keep', title: 'KEEP', headers: ['A'], rows: [['1']], colWidths: [100] }] },
    };
    const before = JSON.stringify(stored);
    const out = absorbOutlineGapMedia(stored, tpl, {});
    expect(JSON.stringify(stored)).toBe(before); // no mutate
    expect(out.s7).toBeUndefined();
    expect(out.s8?.tables?.some((t) => t.id === 'keep')).toBe(true);
    expect(
      out.s8?.tables?.some((t) =>
        (t.rows || []).some((r) => String(r[0] || '').includes('HIGH PRESSURE PUMP DATA'))
      )
    ).toBe(true);
  });

  it('non-WSP templates are no-ops (no gaps)', () => {
    const ps = getOmTemplate('PS', { docType: 'OMM', psTemplateId: 'ps-go-by' } as never);
    expect(outlineGapMajors(ps)).toEqual([]);
    const map: MediaMap = { s7: { ...emptyMedia(), tables: [createWetS7AttachmentIndex()] } };
    expect(absorbOutlineGapMedia(map, ps, {})).toBe(map);
  });

  it('initialOmMedia seeds WSP-TRT indexes onto Hardware (s8), not gap s7', () => {
    const map = initialOmMedia('TRT', null, false, null, null, 'WSP', 'MCI-TRT-9999997-WSP-REV0');
    // Node path seeds indexes then remaps; s7 must be empty/absent, pump rows on s8.
    const s7tables = map.s7?.tables || [];
    const s8rows = (map.s8?.tables || []).flatMap((t) => t.rows || []).map((r) => String(r[0] || ''));
    expect(s7tables.some((t) => (t.rows || []).some((r) => String(r[0]).includes('HIGH PRESSURE PUMP')))).toBe(
      false
    );
    expect(s8rows.some((r) => r.includes('HIGH PRESSURE PUMP DATA'))).toBe(true);
  });

  it('reopening a stored WSP book does not seed the gap index onto Hardware again', () => {
    const open = (m: MediaMap | null) => initialOmMedia('TRT', m, false, null, null, 'WSP', 'MCI-TRT-9999997-WSP-REV0');
    const stored = JSON.parse(JSON.stringify(open(null))) as MediaMap;
    const count = (m: MediaMap) => (m.s8?.tables || []).length;
    let map = stored;
    for (let i = 0; i < 3; i++) map = JSON.parse(JSON.stringify(open(map))) as MediaMap;
    expect(count(map)).toBe(count(stored));
    expect(map).toEqual(stored);
  });

  it('open+close produces zero writes: absorb result must not be assigned back', () => {
    const stored: MediaMap = {
      s7: { ...emptyMedia(), tables: [createWetS7AttachmentIndex()] },
    };
    const snapshot = JSON.parse(JSON.stringify(stored)) as MediaMap;
    const view = absorbOutlineGapMedia(stored, tpl, {});
    // Simulate "close without save": stored unchanged; view is ephemeral.
    expect(stored).toEqual(snapshot);
    expect(view).not.toEqual(stored);
    // remapSeedIndexesOffGaps is the same pure function
    expect(remapSeedIndexesOffGaps(stored, tpl, {})).toEqual(view);
  });

  it('concatMedia keeps imagesJoined: owner wins when defined, else gap (#154)', () => {
    const ownerFalse: MediaMap = {
      s8: { ...emptyMedia(), imagesJoined: false, images: [{ id: 'o', dataUrl: 'o.png', caption: '' }] },
      s7: { ...emptyMedia(), imagesJoined: true, images: [{ id: 'g', dataUrl: 'g.png', caption: '' }] },
    };
    const absorbedOwner = absorbOutlineGapMedia(ownerFalse, tpl, {});
    expect(absorbedOwner.s8?.imagesJoined).toBe(false);
    expect((absorbedOwner.s8?.images || []).map((i) => i.id).sort()).toEqual(['g', 'o']);

    const ownerUndef: MediaMap = {
      s8: { ...emptyMedia(), images: [{ id: 'o', dataUrl: 'o.png', caption: '' }] },
      s7: { ...emptyMedia(), imagesJoined: true, images: [{ id: 'g', dataUrl: 'g.png', caption: '' }] },
    };
    const absorbedGap = absorbOutlineGapMedia(ownerUndef, tpl, {});
    expect(absorbedGap.s8?.imagesJoined).toBe(true);

    const bothUndef: MediaMap = {
      s8: { ...emptyMedia(), images: [{ id: 'o', dataUrl: 'o.png', caption: '' }] },
      s7: { ...emptyMedia(), images: [{ id: 'g', dataUrl: 'g.png', caption: '' }] },
    };
    expect(absorbOutlineGapMedia(bothUndef, tpl, {}).s8?.imagesJoined).toBeUndefined();
  });

  it('first owner edit materializes merged list under s8 and clears s7 in one write', () => {
    const gapTable = createWetS7AttachmentIndex();
    const ownerTable = {
      id: 'hw-keep',
      title: 'KEEP',
      headers: ['A'],
      rows: [['1']],
      colWidths: [100],
    };
    const stored: MediaMap = {
      s7: { ...emptyMedia(), tables: [gapTable] },
      s8: { ...emptyMedia(), tables: [ownerTable] },
    };
    const view = absorbOutlineGapMedia(stored, tpl, {});
    // Simulate delete of absorbed gap table from Hardware view
    const afterDelete = {
      ...view.s8!,
      tables: (view.s8?.tables || []).filter((t) => t.id !== gapTable.id),
    };
    const written = applyMediaChangeMaterializingGaps(stored, 's8', afterDelete, tpl, {});
    expect(written.s7).toBeUndefined();
    expect(written.s8?.tables?.map((t) => t.id)).toEqual(['hw-keep']);
    // save+reopen: absorb of written must not resurrect gap or duplicate
    const reopened = absorbOutlineGapMedia(written, tpl, {});
    expect(reopened.s7).toBeUndefined();
    expect(reopened.s8?.tables?.map((t) => t.id)).toEqual(['hw-keep']);
  });

  it('move of an absorbed item survives save+reopen with no duplicate rows', () => {
    const gapTable = createWetS7AttachmentIndex();
    const ownerTable = {
      id: 'hw-a',
      title: 'A',
      headers: ['A'],
      rows: [['1']],
      colWidths: [100],
    };
    const stored: MediaMap = {
      s7: { ...emptyMedia(), tables: [gapTable] },
      s8: { ...emptyMedia(), tables: [ownerTable] },
    };
    const view = absorbOutlineGapMedia(stored, tpl, {});
    // Move: put absorbed gap table first (was concat owner-then-gap)
    const moved = {
      ...view.s8!,
      tables: [...(view.s8?.tables || [])].reverse(),
    };
    expect(moved.tables!.map((t) => t.id)).toEqual([gapTable.id, 'hw-a']);
    const written = applyMediaChangeMaterializingGaps(stored, 's8', moved, tpl, {});
    expect(written.s7).toBeUndefined();
    const reopened = absorbOutlineGapMedia(written, tpl, {});
    expect(reopened.s7).toBeUndefined();
    expect(reopened.s8?.tables?.map((t) => t.id)).toEqual([gapTable.id, 'hw-a']);
    // no duplicates
    const ids = reopened.s8?.tables?.map((t) => t.id) || [];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('reorder of an absorbed item survives save+reopen with no duplicate rows', () => {
    const gapImg = { id: 'gap-img', dataUrl: 'g.png', caption: 'G' };
    const ownerImg = { id: 'own-img', dataUrl: 'o.png', caption: 'O' };
    const stored: MediaMap = {
      s7: {
        ...emptyMedia(),
        images: [gapImg],
        blockOrder: [{ kind: 'image' as const, id: 'gap-img' }],
      },
      s8: {
        ...emptyMedia(),
        images: [ownerImg],
        blockOrder: [{ kind: 'image' as const, id: 'own-img' }],
      },
    };
    const view = absorbOutlineGapMedia(stored, tpl, {});
    // Reorder blockOrder: gap image before owner
    const reordered = {
      ...view.s8!,
      blockOrder: [
        { kind: 'image' as const, id: 'gap-img' },
        { kind: 'image' as const, id: 'own-img' },
      ],
    };
    const written = applyMediaChangeMaterializingGaps(stored, 's8', reordered, tpl, {});
    expect(written.s7).toBeUndefined();
    const reopened = absorbOutlineGapMedia(written, tpl, {});
    expect(reopened.s7).toBeUndefined();
    expect(reopened.s8?.blockOrder?.map((r) => r.id)).toEqual(['gap-img', 'own-img']);
    expect(reopened.s8?.images?.map((i) => i.id).sort()).toEqual(['gap-img', 'own-img']);
    const ids = reopened.s8?.images?.map((i) => i.id) || [];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('open+close produces zero writes (materialize not invoked; absorb stays pure)', () => {
    const stored: MediaMap = {
      s7: { ...emptyMedia(), tables: [createWetS7AttachmentIndex()] },
      s8: emptyMedia(),
    };
    const snapshot = JSON.parse(JSON.stringify(stored)) as MediaMap;
    // Open: view absorb only
    const view = absorbOutlineGapMedia(stored, tpl, {});
    expect(view.s8?.tables?.length).toBe(1);
    // Close without edit: never call applyMediaChangeMaterializingGaps
    expect(stored).toEqual(snapshot);
    // Stored still has s7; no write occurred
    expect(stored.s7?.tables?.length).toBe(1);
  });

});
