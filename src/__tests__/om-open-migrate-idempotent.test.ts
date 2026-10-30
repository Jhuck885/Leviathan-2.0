/**
 * Should 1: open still migrates non-number state (refile, WTP, media).
 *
 * Contract:
 * - Each migration runs on open (refile buckets, WTP hidden/titles, parent-dup media).
 * - AutoSave baseline is the post-open snapshot (applyDraftToState return), so
 *   open alone does not POST even when migrated state ≠ pre-open stored bytes.
 * - Re-opening the post-open snapshot is identity for the migrated fields
 *   (and full fingerprint when cover/revisions/media round-trip).
 *
 * Numbers stay pure on load (covered by open-load-pure + freeze); this file
 * only covers the non-number migrations that remain intentional.
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import {
  applyDraftToState,
  type LoadedDraft,
  type OmBuilderContext,
} from '@/lib/om-builder-model';
import { emptyCover } from '@/lib/om-front-matter';
import {
  persistableDraftFingerprint,
  type PersistableDraftSlice,
} from '@/lib/om-persist-baseline';
import { emptySectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { WTP_HIDDEN, WTP_TITLES } from '@/lib/om-presets/ftx-wtp-verbiage';
import { rebucketCustomSections } from '@/lib/om-custom-buckets';
import { getOmTemplate } from '@/lib/om-template';
import { insertCustomAfter } from '@/lib/om-section-numbering';

type Opened = {
  customs: Record<number, CustomSection[]>;
  overrides: SectionOverrides;
  media: Record<string, unknown>;
  slice: PersistableDraftSlice;
};

const STABLE_REV = [{ rev: '0', date: '2026-01-01', description: 'seed', by: 'test' }];

function open(
  ctx: OmBuilderContext,
  draft: Partial<LoadedDraft> & { fields?: Record<string, string> }
): Opened {
  let customs: Record<number, CustomSection[]> = {};
  let overrides = emptySectionOverrides();
  let media: Record<string, unknown> = {};
  const slice = applyDraftToState(
    ctx,
    {
      fields: draft.fields || { s1: 'x' },
      customSections: draft.customSections || {},
      sectionOverrides: draft.sectionOverrides,
      mediaMap: draft.mediaMap || {},
      cover: draft.cover || emptyCover(),
      revisionRows: draft.revisionRows || STABLE_REV,
      ctx: { ...ctx, ...(draft.ctx || {}) },
    } as LoadedDraft,
    {
      setFields: () => {},
      setMediaMap: (v) => {
        media = v as Record<string, unknown>;
      },
      setCustomSections: (v) => {
        customs = v;
      },
      setCover: () => {},
      setRevisionRows: () => {},
      setCtx: () => {},
      setSectionOverrides: (v) => {
        overrides = v;
      },
    }
  );
  return { customs, overrides, media, slice };
}

/** Re-open using the full post-open persistable snapshot (what AutoSave would store). */
function reopen(ctx: OmBuilderContext, first: PersistableDraftSlice): Opened {
  return open(ctx, {
    fields: first.fields,
    customSections: first.customSections,
    sectionOverrides: first.sectionOverrides,
    mediaMap: first.mediaMap,
    cover: first.cover as never,
    revisionRows: first.revisionRows as never,
  });
}

describe('open migrations: refile / WTP / media are idempotent vs AutoSave baseline', () => {
  it('refile: mis-bucketed custom moves to template major; second open identity; baseline = opened', () => {
    const ctx: OmBuilderContext = {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
      client: 'E2E',
      description: 'refile',
    } as OmBuilderContext;
    const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by', docType: 'OMM' });
    const inserted = insertCustomAfter({
      major: 1,
      contextNum: '1.1',
      level: 2,
      title: 'Misbucket',
      content: 'body',
      fixed: tpl.fixed,
      customs: [],
      numberOverrides: {},
      hiddenIds: [],
    });
    const wrongBuckets: Record<number, CustomSection[]> = {
      99: inserted.customs.map((s) => ({ ...s })),
    };
    const first = open(ctx, {
      customSections: wrongBuckets,
      sectionOverrides: { ...emptySectionOverrides(), numbers: inserted.numberOverrides },
    });

    // Open refiles onto a real template major; bucket 99 holds no rows.
    expect((first.customs[99] || []).length).toBe(0);
    expect(Object.values(first.customs).flat().some((s) => s.title === 'Misbucket')).toBe(true);
    expect(Object.values(first.customs).flat().some((s) => s.sectionNum.startsWith('1.'))).toBe(
      true
    );

    // AutoSave baseline is the opened snapshot — identity with current → no POST.
    expect(persistableDraftFingerprint(first.slice)).toBe(
      persistableDraftFingerprint({
        ...first.slice,
        customSections: first.customs,
        sectionOverrides: first.overrides,
      })
    );

    const second = reopen(ctx, first.slice);
    expect(persistableDraftFingerprint(second.slice)).toBe(
      persistableDraftFingerprint(first.slice)
    );
    expect(rebucketCustomSections(second.customs)).toEqual(
      rebucketCustomSections(first.customs)
    );
  });

  it('WTP: injects hidden/titles only when no saved overrides; second open matches; baseline stable', () => {
    const ctx: OmBuilderContext = {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      docType: 'OMM',
      psTemplateId: 'ps-wtp',
      client: 'E2E',
      description: 'wtp',
    } as OmBuilderContext;

    // No saved sectionOverrides → WTP preset injected.
    const first = open(ctx, {
      fields: { s1: 'x' },
      sectionOverrides: undefined,
    });
    for (const id of WTP_HIDDEN) {
      expect(first.overrides.hidden).toContain(id);
    }
    for (const [id, title] of Object.entries(WTP_TITLES)) {
      expect(first.overrides.titles[id]).toBe(title);
    }

    // Baseline = opened → open alone does not POST.
    expect(persistableDraftFingerprint(first.slice)).toBe(
      persistableDraftFingerprint({
        ...first.slice,
        sectionOverrides: first.overrides,
      })
    );

    // Re-open of the post-open snapshot: migrated WTP fields stay put.
    const second = reopen(ctx, first.slice);
    expect(second.overrides.hidden).toEqual(first.overrides.hidden);
    for (const [id, title] of Object.entries(WTP_TITLES)) {
      expect(second.overrides.titles[id]).toBe(title);
    }
    // Full fingerprint: normalize may add omitToc on the saved-overrides path.
    // Compare after normalizing both through a second open of the *same* saved shape
    // (second vs third) to prove steady-state idempotency once stored.
    const third = reopen(ctx, second.slice);
    expect(persistableDraftFingerprint(third.slice)).toBe(
      persistableDraftFingerprint(second.slice)
    );
  });

  it('media: parent-body duplicate custom moves media onto parent id; second open is identity', () => {
    const ctx: OmBuilderContext = {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
      client: 'E2E',
      description: 'media',
    } as OmBuilderContext;
    const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by', docType: 'OMM' });
    const parentEntries = Object.entries(tpl.parentHeadings || {});
    expect(parentEntries.length).toBeGreaterThan(0);
    const [parentNum, parentTitle] = parentEntries[0];
    const dupId = 'custom-parent-dup-1';
    const customs: Record<number, CustomSection[]> = {
      1: [
        {
          id: dupId,
          sectionNum: parentNum,
          title: parentTitle,
          content: 'absorbed into parent',
          level: 2,
        },
      ],
    };
    const mediaMap = {
      [dupId]: {
        images: [{ id: 'img1', dataUrl: 'data:image/png;base64,xx', caption: 'c' }],
        tables: [],
        alerts: [],
        pdfs: [],
        hmiPlates: [],
      },
    };
    const first = open(ctx, {
      customSections: customs,
      mediaMap: mediaMap as never,
      sectionOverrides: emptySectionOverrides(),
    });
    expect(Object.values(first.customs).flat().some((s) => s.id === dupId)).toBe(false);
    expect(first.media[dupId]).toBeUndefined();
    // Media landed on a parent field id.
    const moved = Object.entries(first.media).some(
      ([k, v]) =>
        k !== dupId &&
        Array.isArray((v as { images?: unknown[] })?.images) &&
        ((v as { images: unknown[] }).images || []).some(
          (img) => (img as { id?: string })?.id === 'img1'
        )
    );
    expect(moved).toBe(true);

    expect(persistableDraftFingerprint(first.slice)).toBe(
      persistableDraftFingerprint({
        ...first.slice,
        customSections: first.customs,
        mediaMap: first.media as never,
      })
    );

    const second = reopen(ctx, first.slice);
    expect(persistableDraftFingerprint(second.slice)).toBe(
      persistableDraftFingerprint(first.slice)
    );
    expect(second.media[dupId]).toBeUndefined();
  });
});
