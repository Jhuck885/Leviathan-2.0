/**
 * Outline-gap media absorb: display-only remap; seed remap for new books.
 *
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import {
  absorbOutlineGapMedia,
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
});
