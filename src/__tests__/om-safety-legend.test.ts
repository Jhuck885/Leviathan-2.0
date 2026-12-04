import { createHash } from 'node:crypto';
import { asMainWetColors } from './fixtures/wet-main-colors';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>() }));

vi.mock('@/lib/prisma', () => ({ isDatabaseConfigured: () => true, prisma: {} }));
vi.mock('@/repositories/implementations/prisma-om-manual-repository', () => ({
  getPrismaOmManualRepository: () => ({
    saveFull: async (p: Record<string, unknown>) => {
      const now = new Date().toISOString();
      const row = { id: 'r1', createdAt: now, updatedAt: now, ...p };
      store.rows.set(String(p.documentNumber), row);
      return row;
    },
    getFull: async (n: string) => store.rows.get(n) ?? null,
    listSummaries: async () =>
      [...store.rows.values()].map((r) => ({ documentNumber: r.documentNumber, status: r.status })),
  }),
}));

import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { effectiveAlertLabel, effectiveAlertText, renderSafetyAlertHtml, renderSafetyLegendHtml } from '@/lib/om-safety';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { REVISION_DATE } from './fixtures/revision-date';
import { emptySectionOverrides, normalizeSectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { SAFETY_ALERT_DEFS } from '@/lib/om-media';
import { SAFETY_ICON_DATA } from '@/lib/om-safety-icons';
import {
  legendOverrideFor,
  moveLegendItem,
  normalizeSafetyLegend,
  resetLegendItem,
  resolveSafetyLegend,
  setLegendText,
} from '@/lib/om-safety-legend';
import { extractOverrides } from '@/lib/om-builder-model';
import { getUserTemplate, saveUserTemplate, seedDraftFromUserTemplate } from '@/lib/om-user-templates';
import { listTemplateRecords, saveTemplateRecord } from '@/lib/draft-cabinet';
import { exportOmPdf } from '@/lib/om-pdf-export';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];

const ps = { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx;
const trt = { documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx;

// Rebaselined for body default 13px (was 11); prior main aadc9e4 (stock legend, and a full manual with 1.3 content), fake clock 2026-10-19T12:00Z.
const MAIN_LEGEND_SHA = 'a82cba384aad658c7c840fd53c32d51020f2b93957ba3dff9593ebd4fcebc382';
const MAIN_DOC_SHA: Record<string, string> = {
  // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
  ps: '7be7d4ccc4fb96aa6975b4ef36bb57fef06b4c09546db4a1348347f158f8e7b1',
  trt: '2024c0090230d63f4cdc0624b6d67912c33ae9aadff988927d5875ab23cd0423',
};

const sha = (s: string) => createHash('sha256').update(asMainWetColors(s)).digest('hex');

function docHtml(ctx: Ctx, sectionOverrides: SectionOverrides = emptySectionOverrides()): string {
  const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
  return buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: { s1_3_1: 'Follow the site safety plan.' },
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: {},
    sectionOverrides,
  });
}

/** The legend's four alert boxes (it is the first block after its opening div). */
function legendBlock(html: string): string {
  const start = html.indexOf('<div class="om-safety-legend"');
  expect(start).toBeGreaterThan(-1);
  expect(html.indexOf('<div class="om-safety-legend"', start + 1)).toBe(-1);
  let end = start;
  for (let i = 0; i < 4; i += 1) end = html.indexOf('class="om-safety-msg"', end + 1);
  return html.slice(start, html.indexOf('</div></div>', end) + 12);
}

const labelsIn = (html: string) =>
  [...legendBlock(html).matchAll(/class="om-safety-label"[^>]*>([^<]*)</g)].map((m) => m[1]);
const iconsIn = (html: string) =>
  [...legendBlock(html).matchAll(/<img src="([^"]+)" alt="([^"]+)"/g)].map((m) => [m[2], m[1]]);

const edited = () =>
  normalizeSafetyLegend({
    items: { DANGER: { label: 'HAZARD', definition: 'Energized equipment. Lock out before work.' } },
    order: ['DANGER', 'WARNING', 'CAUTION', 'NOTE'],
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(REVISION_DATE);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  store.rows.clear();
});

describe('safety legend defaults', () => {
  it('stock legend is the current defaults, and empty overrides match it', () => {
    const a = sha(renderSafetyLegendHtml());
    expect(sha(renderSafetyLegendHtml(undefined))).toBe(a);
    expect(sha(renderSafetyLegendHtml({}))).toBe(a);
    expect(labelsIn(renderSafetyLegendHtml())).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
  });

  it('a manual with no legend changes prints the current default legend (PS and TRT)', () => {
    expect(labelsIn(docHtml(ps))).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
    expect(labelsIn(docHtml(trt))).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
  });

  it('values equal to the defaults are not stored, and saved overrides gain no new key', () => {
    const same = {
      items: { WARNING: { label: SAFETY_ALERT_DEFS.WARNING.label, definition: SAFETY_ALERT_DEFS.WARNING.definition } },
    };
    expect(normalizeSafetyLegend(same)).toBeUndefined();
    const saved = normalizeSectionOverrides({ hidden: ['s2'], titles: {}, numbers: {}, safetyLegend: same });
    expect('safetyLegend' in saved).toBe(false);
    // A stored order is data: kept as stored, even when it equals the print order (never rewritten on open).
    const withOrder = { ...same, order: ['DANGER', 'WARNING', 'CAUTION', 'NOTE'] };
    expect(normalizeSafetyLegend(withOrder)).toEqual({ order: ['DANGER', 'WARNING', 'CAUTION', 'NOTE'] });
    expect(JSON.stringify(normalizeSectionOverrides({ hidden: [], titles: {}, numbers: {} }))).toBe(
      JSON.stringify({ titles: {}, hidden: [], numbers: {}, pages: {}, omitToc: false })
    );
  });
});

describe('safety legend overrides', () => {
  it('render in the preview / export document HTML with icons unchanged', () => {
    const html = docHtml(ps, { ...emptySectionOverrides(), safetyLegend: edited() });
    expect(labelsIn(html)).toEqual(['HAZARD', 'WARNING', 'CAUTION', 'NOTE']);
    expect(legendBlock(html)).toContain('Energized equipment. Lock out before work.');
    expect(legendBlock(html)).not.toContain(SAFETY_ALERT_DEFS.DANGER.definition);
    expect(iconsIn(html)).toEqual([
      ['DANGER', SAFETY_ICON_DATA.DANGER],
      ['WARNING', SAFETY_ICON_DATA.WARNING],
      ['CAUTION', SAFETY_ICON_DATA.CAUTION],
      ['NOTE', SAFETY_ICON_DATA.NOTE],
    ]);
  });

  it('reach the print window written by exportOmPdf', async () => {
    let written = '';
    const fakeWin = {
      document: {
        open: () => {},
        write: (s: string) => {
          written += s;
        },
        close: () => {},
        images: [],
        getElementById: () => null,
      },
      close: () => {},
    };
    vi.stubGlobal('window', { open: () => fakeWin, location: { origin: 'https://example.test' } });
    vi.useRealTimers();
    const html = docHtml(ps, { ...emptySectionOverrides(), safetyLegend: edited() });
    await expect(exportOmPdf(html, 'x.pdf', undefined, 'PS', undefined)).rejects.toThrow();
    expect(written).toContain('<div id="om-root">');
    expect(labelsIn(written)).toEqual(['HAZARD', 'WARNING', 'CAUTION', 'NOTE']);
    expect(written).toContain('Energized equipment. Lock out before work.');
  });

  it('keeps a stored custom order in the data but always prints the locked order', () => {
    expect(resolveSafetyLegend({ order: ['NOTE'] }).map((r) => r.type)).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
    expect(normalizeSafetyLegend({ order: ['NOTE'] })?.order).toEqual(['NOTE', 'DANGER', 'WARNING', 'CAUTION']);
    expect(resolveSafetyLegend({ order: ['NOTE', 'NOTE', 'BOGUS', 'CAUTION'] }).map((r) => r.type)).toEqual([
      'DANGER',
      'WARNING',
      'CAUTION',
      'NOTE',
    ]);
    // A book saved while the ANSI order was the default still prints the locked order, and opening keeps its data.
    const ansiOrder = ['DANGER', 'WARNING', 'CAUTION', 'NOTE'] as const;
    expect(resolveSafetyLegend({ order: [...ansiOrder] }).map((r) => r.type)).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
    expect(normalizeSafetyLegend({ order: [...ansiOrder] })?.order).toEqual([...ansiOrder]);
    expect(moveLegendItem(undefined, 'DANGER', -1)).toBeUndefined();
    const html = docHtml(trt, { ...emptySectionOverrides(), safetyLegend: { order: ['NOTE', 'DANGER', 'CAUTION', 'WARNING'] } });
    expect(labelsIn(html)).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
    expect(normalizeSafetyLegend({ order: ['NOTE', 'DANGER', 'CAUTION', 'WARNING'] })?.order).toEqual([
      'NOTE',
      'DANGER',
      'CAUTION',
      'WARNING',
    ]);
  });

  it('reset to default restores one alert, keeps others and any stored order; back to stock when all reset', () => {
    let o = setLegendText(undefined, 'DANGER', 'definition', 'Reworded.');
    o = setLegendText(o, 'NOTE', 'label', 'INFO');
    o = resetLegendItem(o, 'DANGER');
    expect(o).toEqual({ items: { NOTE: { label: 'INFO' } } });
    o = resetLegendItem(o, 'NOTE');
    expect(o).toBeUndefined();
    expect(labelsIn(renderSafetyLegendHtml(o))).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
  });

  it('blank text prints the default', () => {
    const o = setLegendText(undefined, 'WARNING', 'label', '   ');
    expect(o).toEqual({ items: { WARNING: { label: '   ' } } });
    expect(resolveSafetyLegend(o).find((r) => r.type === 'WARNING')?.label).toBe('WARNING');
  });

  it('HTML-escapes label and definition', () => {
    const o = normalizeSafetyLegend({
      items: { NOTE: { label: '<b>NOTE</b> & "x"', definition: 'Use <script>alert(1)</script> & keep\nline two' } },
    });
    const html = renderSafetyLegendHtml(o);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>NOTE</b>');
    expect(html).toContain('&lt;b&gt;NOTE&lt;/b&gt; &amp; &quot;x&quot;');
    expect(html).toContain('Use &lt;script&gt;alert(1)&lt;/script&gt; &amp; keep<br>line two');
    const doc = docHtml(ps, { ...emptySectionOverrides(), safetyLegend: o });
    expect(doc).not.toContain('<script>alert(1)');
  });
});

describe('templates keep legend overrides', () => {
  it('local template snapshot → new manual', () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    });
    vi.stubGlobal('window', { dispatchEvent: () => true });
    const overrides = { ...emptySectionOverrides(), safetyLegend: edited() };
    const row = saveUserTemplate({
      name: 'Legend template',
      division: 'PS',
      ownerEmail: 'writer@motorcontrols.com',
      fields: {},
      customSections: {},
      sectionOverrides: overrides,
    });
    const reread = getUserTemplate(row.id);
    expect(reread).not.toBeNull();
    const draft = seedDraftFromUserTemplate('MCI-PS-9999998-OMM-REV1', { ...ps }, reread!);
    const opened = extractOverrides(JSON.parse(JSON.stringify(draft)));
    expect(opened.safetyLegend).toEqual(edited());
    expect(labelsIn(docHtml(ps, opened))).toEqual(['HAZARD', 'WARNING', 'CAUTION', 'NOTE']);
  });

  it('server template record round-trip', async () => {
    const overrides = { ...emptySectionOverrides(), safetyLegend: edited() };
    await saveTemplateRecord('writer@motorcontrols.com', {
      id: 'user:legend1',
      name: 'Legend template',
      division: 'PS',
      kind: 'OMM',
      snapshot: { fields: {}, customSections: {}, sectionOverrides: overrides, mediaMap: {} },
    });
    const list = await listTemplateRecords();
    const snap = (list.find((t) => t.id === 'user:legend1')?.snapshot || {}) as { sectionOverrides?: unknown };
    expect(normalizeSectionOverrides(snap.sectionOverrides).safetyLegend).toEqual(edited());
  });
});

describe('inline safety alerts follow the legend', () => {
  // Captured on origin/main eab6f3b with the same fixture, fake clock 2026-10-19T12:00Z.
  const MAIN_INLINE_SHA: Record<string, string> = {
    // Alert label column is 96px (was 158px); with SAFETY_LABEL_COL_PX at 158 the earlier hashes return.
    ps: '28c00dd74cdfe94c3d15689e82805e992a1947cde1374bfc1a5069ab7c5f9ab6',
    trt: 'f563c6a8143a5a88b587f2bff21ebe9f282e4dfc6edd2f4cac475ff5b731dc30',
  };

  type Media = Parameters<typeof buildOmDocumentHtml>[0]['mediaMap'];
  const alerts = [
    { id: 'a1', type: 'DANGER', message: SAFETY_ALERT_DEFS.DANGER.definition },
    { id: 'a2', type: 'DANGER', message: 'Typed DANGER message stays.' },
    { id: 'a3', type: 'WARNING', message: '' },
    { id: 'a4', type: 'CHECK', message: 'Check the valve.' },
  ];
  const media = (hmi: boolean) =>
    ({
      s1_3_1: { images: [], tables: [], alerts },
      ...(hmi
        ? {
            s4_1_2: {
              images: [],
              tables: [],
              alerts: [],
              hmiPlates: [
                {
                  id: 'h1',
                  title: 'Main screen',
                  description: 'Desc',
                  dataUrl: 'data:image/png;base64,AAAA',
                  alerts: [{ id: 'h1a', type: 'DANGER', message: SAFETY_ALERT_DEFS.DANGER.definition }],
                },
              ],
            },
          }
        : {}),
    }) as unknown as Media;

  function inlineDoc(ctx: Ctx, sectionOverrides: SectionOverrides = emptySectionOverrides()): string {
    const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
    return buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: { s1_3_1: 'Follow the site safety plan.', s4_1_2: 'HMI text.' },
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: media(ctx.projectType === 'TRT'),
      sectionOverrides,
    });
  }

  /** Inline boxes only (the legend's own boxes are cut out). */
  function inlineBoxes(html: string): { type: string; label: string; msg: string }[] {
    const leg = legendBlock(html);
    const rest = html.replace(leg, '');
    return [...rest.matchAll(/<div class="om-safety-alert"([^>]*)>([\s\S]*?)<div class="om-safety-label"[^>]*>([^<]*)<\/div><div class="om-safety-msg"[^>]*>([\s\S]*?)<\/div><\/div>/g)].map(
      (m) => ({
        type: /data-om-type="([^"]+)"/.exec(m[1])?.[1] || /alt="([^"]+)"/.exec(m[2])?.[1] || '',
        label: m[3],
        msg: m[4],
      })
    );
  }

  const renamed = () =>
    normalizeSafetyLegend({ items: { DANGER: { label: 'HAZARD', definition: 'Energized equipment. Lock out first.' } } });

  it('a manual with inline alerts and no legend changes prints stock labels from the defaults', () => {
    const boxes = inlineBoxes(inlineDoc(ps));
    expect(boxes.find((b) => b.type === 'DANGER')?.label).toBe('DANGER');
    expect(boxes.find((b) => b.type === 'WARNING')?.label).toBe('WARNING');
    expect(boxes.find((b) => b.type === 'CHECK')?.label).toBe(SAFETY_ALERT_DEFS.CHECK.label);
  });

  it('after a rename, DANGER boxes show the new label; stock-text boxes show the new definition; icons unchanged', () => {
    const html = inlineDoc(trt, { ...emptySectionOverrides(), safetyLegend: renamed() });
    const boxes = inlineBoxes(html);
    const danger = boxes.filter((b) => b.type === 'DANGER');
    expect(danger.length).toBe(3);
    expect(danger.every((b) => b.label === 'HAZARD')).toBe(true);
    expect(danger.filter((b) => b.msg.includes('Energized equipment. Lock out first.')).length).toBe(2);
    expect(danger.filter((b) => b.msg.includes('Typed DANGER message stays.')).length).toBe(1);
    expect(html).not.toContain(SAFETY_ALERT_DEFS.DANGER.definition);
    expect(boxes.find((b) => b.type === 'WARNING')?.label).toBe('WARNING');
    expect(boxes.find((b) => b.type === 'CHECK')?.label).toBe(SAFETY_ALERT_DEFS.CHECK.label);
    const dangerIcons = [...html.matchAll(/data-om-type="DANGER"[\s\S]*?<img src="([^"]+)" alt="DANGER"/g)].map((m) => m[1]);
    expect(dangerIcons.length).toBeGreaterThanOrEqual(3);
    expect(dangerIcons.every((src) => src === SAFETY_ICON_DATA.DANGER)).toBe(true);
  });

  it('a label-only rename keeps the stock definition in the boxes', () => {
    const html = inlineDoc(ps, { ...emptySectionOverrides(), safetyLegend: normalizeSafetyLegend({ items: { DANGER: { label: 'HAZARD' } } }) });
    const danger = inlineBoxes(html).filter((b) => b.type === 'DANGER');
    expect(danger.map((b) => b.label)).toEqual(['HAZARD', 'HAZARD']);
    expect(danger[0].msg).toContain(SAFETY_ALERT_DEFS.DANGER.definition);
  });

  it('after reset, inline alerts are back to the current stock labels', () => {
    let o = renamed();
    o = resetLegendItem(o, 'DANGER');
    expect(o).toBeUndefined();
    const boxes = inlineBoxes(inlineDoc(ps, normalizeSectionOverrides({ safetyLegend: o })));
    expect(boxes.filter((b) => b.type === 'DANGER').every((b) => b.label === 'DANGER')).toBe(true);
  });

  it('escapes legend text used in inline boxes', () => {
    const o = normalizeSafetyLegend({ items: { DANGER: { label: '<i>HAZ</i>', definition: '<img src=x onerror=alert(1)> & more' } } });
    const html = inlineDoc(ps, { ...emptySectionOverrides(), safetyLegend: o });
    const danger = inlineBoxes(html).filter((b) => b.type === 'DANGER');
    expect(danger[0].label).toBe('&lt;i&gt;HAZ&lt;/i&gt;');
    expect(html).not.toContain('<img src=x');
    expect(danger[0].msg).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; more');
  });
});

describe('legend definitions render the same everywhere', () => {
  const tricky = 'See <b>bold</b> {b}markers{/b} at https://example.com/manual?a=1&b=2\nSecond line';
  const legend = () => normalizeSafetyLegend({ items: { DANGER: { definition: tricky } } });
  const msgOf = (html: string) => html.match(/class="om-safety-msg"[^>]*>([\s\S]*?)<\/div><\/div>/)![1];

  it('legend box and inherited inline box print the definition as identical plain text', () => {
    const legendHtml = renderSafetyLegendHtml(legend());
    const legendMsg = [...legendHtml.matchAll(/data-om-type="DANGER"[\s\S]*?class="om-safety-msg"[^>]*>([\s\S]*?)<\/div><\/div>/g)][0][1];
    const inlineMsg = msgOf(renderSafetyAlertHtml({ id: 'x', type: 'DANGER', message: SAFETY_ALERT_DEFS.DANGER.definition }, '#00468B', legend()));
    expect(inlineMsg).toBe(legendMsg);
    expect(inlineMsg).toBe(
      'See &lt;b&gt;bold&lt;/b&gt; {b}markers{/b} at https://example.com/manual?a=1&amp;b=2<br>Second line'
    );
    expect(inlineMsg).not.toContain('<a ');
    expect(inlineMsg).not.toContain('<strong');
  });

  it('a typed message keeps the rich-text rendering, unchanged by the legend', () => {
    const typed = { id: 'y', type: 'DANGER' as const, message: 'Typed {b}bold{/b} see https://example.com' };
    expect(renderSafetyAlertHtml(typed, '#00468B', legend())).toBe(renderSafetyAlertHtml(typed, '#00468B', undefined));
    expect(msgOf(renderSafetyAlertHtml(typed))).toContain('<strong');
  });

  it('the replacement definition is normalized like a typed message', () => {
    const o = normalizeSafetyLegend({ items: { NOTE: { definition: 'One   \n\n\n\nTwo \u2022 three' } } });
    const eff = effectiveAlertText({ type: 'NOTE', message: SAFETY_ALERT_DEFS.NOTE.definition }, o);
    expect(eff.message).toBe('One\n\nTwo\n\u2022 three');
    const html = renderSafetyAlertHtml({ id: 'n', type: 'NOTE', message: SAFETY_ALERT_DEFS.NOTE.definition }, '#00468B', o);
    expect(msgOf(html)).toBe('One<br><br>Two<br>\u2022 three');
  });
});

describe('box editor text (effectiveAlertText)', () => {
  const o = () => normalizeSafetyLegend({ items: { DANGER: { label: 'HAZARD', definition: 'New danger text.' } } });
  it('shows the legend label and definition when inherited; stores nothing new', () => {
    const al = { type: 'DANGER' as const, message: SAFETY_ALERT_DEFS.DANGER.definition };
    const eff = effectiveAlertText(al, o());
    expect(eff).toEqual({ label: 'HAZARD', message: 'New danger text.', labelFromLegend: true, definitionFromLegend: true });
    expect(al.message).toBe(SAFETY_ALERT_DEFS.DANGER.definition);
    expect(effectiveAlertLabel('DANGER', o())).toBe('HAZARD');
    expect(effectiveAlertLabel('CHECK', o())).toBe(SAFETY_ALERT_DEFS.CHECK.label);
  });
  it('keeps a typed message, and shows stock text without overrides', () => {
    expect(effectiveAlertText({ type: 'DANGER', message: 'Typed.' }, o())).toEqual({
      label: 'HAZARD',
      message: 'Typed.',
      labelFromLegend: true,
      definitionFromLegend: false,
    });
    expect(effectiveAlertText({ type: 'DANGER', message: SAFETY_ALERT_DEFS.DANGER.definition }, undefined)).toEqual({
      label: 'DANGER',
      message: SAFETY_ALERT_DEFS.DANGER.definition,
      labelFromLegend: false,
      definitionFromLegend: true,
    });
  });
});

describe('legend override keys are limited to the four legend alerts', () => {
  const hostile = () =>
    JSON.parse(
      '{"items":{"__proto__":{"label":"P"},"constructor":{"label":"C","definition":"C"},"toString":{"label":"T"},' +
        '"BOGUS":{"label":"B"},"CHECK":{"label":"K"},"DANGER":{"label":"OK"}},' +
        '"order":["__proto__","constructor","BOGUS","CHECK","NOTE"]}'
    );

  it('drops __proto__, constructor, made-up and non-legend keys', () => {
    const o = normalizeSafetyLegend(hostile());
    expect(o).toEqual({ items: { DANGER: { label: 'OK' } }, order: ['NOTE', 'DANGER', 'WARNING', 'CAUTION'] });
    expect(Object.keys(o!.items!)).toEqual(['DANGER']);
    expect(({} as Record<string, unknown>).label).toBeUndefined();
    expect(Object.getPrototypeOf(o!.items)).toBe(Object.prototype);
  });

  it('lookups for those keys return nothing and render stock', () => {
    const raw = hostile();
    for (const k of ['__proto__', 'constructor', 'toString', 'BOGUS', 'CHECK']) expect(legendOverrideFor(raw, k)).toBeNull();
    expect(resolveSafetyLegend(raw).map((r) => r.label)).toEqual(['OK', 'WARNING', 'CAUTION', 'NOTE']);
    expect(effectiveAlertText({ type: 'CHECK', message: 'x' }, raw).label).toBe(SAFETY_ALERT_DEFS.CHECK.label);
    expect(normalizeSafetyLegend({ items: { constructor: { label: 'C' } } })).toBeUndefined();
    expect(normalizeSafetyLegend({ items: Object.create({ DANGER: { label: 'inherited' } }) })).toBeUndefined();
  });
});


