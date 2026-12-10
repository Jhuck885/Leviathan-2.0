// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { asMainWetColors } from './fixtures/wet-main-colors';
import { PRINT_SYMBOL_CHARS, printText, sanitizePrintForAcrobat } from '@/lib/om-print-acrobat';
import { OM_SYMBOLS } from '@/lib/om-symbols';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { atRevisionDate } from './fixtures/revision-date';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';

const SYMBOLS = ['\u2190', '\u2193', '\u2191', '\u2192', '\u2197', '\u2198', '\u00B0', '\u2713', '\u00B5', '\u00A9', '\u2122', '\u0394', '\u00D8'];

/** The print text rule as it was on main f060d90, before Symbol-menu characters were kept. */
function legacyAscii(s: string): string {
  return String(s || '')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u2192\u21d2\u2794\u279c]/g, '->')
    .replace(/[\u2190]/g, '<-')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00b0/g, ' deg')
    .replace(/[^\t\n\r\x20-\x7e\u2022\u00B7\u25E6\u25CB\u25CF\u25AA\u25A0]/g, ' ');
}

function sanitize(bodyHtml: string): string {
  const doc = document.implementation.createHTMLDocument('');
  doc.body.innerHTML = `<div id="om-root">${bodyHtml}</div>`;
  sanitizePrintForAcrobat(doc);
  return doc.body.innerHTML;
}

describe('print text keeps Symbol-menu characters', () => {
  it('allows exactly the non-ASCII characters of the Symbol menu', () => {
    expect([...PRINT_SYMBOL_CHARS].sort()).toEqual([...SYMBOLS].sort());
    const fromMenu = new Set(OM_SYMBOLS.flatMap((s) => Array.from(s.value)).filter((c) => c > '\u007e'));
    expect(new Set(PRINT_SYMBOL_CHARS)).toEqual(fromMenu);
  });

  it.each(SYMBOLS)('%s survives the print transform', (c) => {
    expect(printText(c)).toBe(c);
    expect(printText(`Turn \u201cA\u201d ${c} 40${c}\u2013B`)).toBe(`Turn "A" ${c} 40${c}-B`);
  });

  it('keeps all eleven in a paragraph, a table cell and a flattened heading', () => {
    const all = SYMBOLS.join(' ');
    const out = sanitize(`<p>Arrows ${all}</p><table><tr><td>Cell ${all} 5\u00B5m</td></tr></table><h3 class="om-sub-heading">Head ${all}</h3>`);
    expect(out).toContain(`<p>Arrows ${all}</p>`);
    expect(out).toContain(`<td>Cell ${all} 5\u00B5m</td>`);
    expect(out).toContain(`Head ${all}</h3>`);
  });

  it.each([
    ['en dash, em dash, minus', '1\u20132\u20143\u22124'],
    ['double arrow and other arrows', 'a \u21d2 b \u2794 c \u279c d'],
    ['spaces', 'a\u00a0b\u202fc'],
    ['smart quotes', '\u2018one\u2019 \u201ctwo\u201d'],
    ['ellipsis', 'wait\u2026'],
    ['bullets', '\u2022 \u00B7 \u25E6 \u25CB \u25CF \u25AA \u25A0 x'],
    ['other non-ASCII', 'caf\u00e9 \u2264 \u00bd \u03a9 \u2194 \u21d4 \u00ae \u0301'],
    ['astral', 'pump \u{1F600} ok'],
    ['plain ASCII', 'Pump 1 -> 2, <tag> & "q"'],
  ])('ASCII rule unchanged for %s', (_n, s) => {
    expect(printText(s)).toBe(legacyAscii(s));
  });

  it('a symbol between other characters only changes the symbol', () => {
    const s = '\u201cA\u201d\u2192\u2013\u00e9\u00B0\u2026';
    expect(printText(s)).toBe('"A"\u2192- \u00B0...');
  });
});

describe('stock manuals in the print window', () => {
  // Printed (sanitized) HTML of stock manuals, captured on main f060d90 (re-checked on 99c0c39), fake clock 2026-10-19T12:00Z.
  const MAIN: Record<string, { sha: string; symbols: string }> = {
    // Re-baselined 2026-12-04 for the legend (DANGER, WARNING, CAUTION, NOTE) and VERT's new default definitions; with the old legend defaults the earlier hashes return.
    // Alert label column is 96px (was 158px); with SAFETY_LABEL_COL_PX at 158 the earlier hashes return.
    // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
    ps: { sha: 'f698ac4fec73c05851eb139996262fddd5fff0a0e0f2c839a1b5fa542c259d42', symbols: '\u00B0' },
    psHousing: { sha: '49c29d329a90b0dc731f4cb1d73908a8fac30b5e21c2cc2d323c7ccb154bf032', symbols: '' },
    psWtp: { sha: '9e941665c13d13d7bfae01dd54e29fe69b1ebf0bdae739c0af92b3600f2a76be', symbols: '\u00B0' },
    trt: { sha: '91ae2beab265352e9ff988d7c00e39fead41566eb77df35b9674783ab9a04954', symbols: '\u00B0\u0394' },
    trtMmf: { sha: '80d98f44c869173dc43e86cf654b938ebcca3256f21abc0e70b0b0303a051219', symbols: '' },
  };
  type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
  const ctxs: Record<string, Ctx> = {
    ps: { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx,
    psHousing: { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-housing-unit' } as Ctx,
    psWtp: { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-wtp' } as Ctx,
    trt: { documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx,
    trtMmf: { documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'mmf-filter-maint' } as Ctx,
  };
  const printed = (ctx: Ctx) => {
    const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
    const fields = initialOmFields(ctx as never);
    const mediaMap = initialOmMedia(ctx.projectType, null, false, ctx.psTemplateId, ctx.wetTemplateId, ctx.docType, ctx.documentNumber);
    const html = atRevisionDate(() =>
      buildOmDocumentHtml({ ctx, cover: emptyCover(), revisionRows: defaultRevisionRows(ctx), fields, fixed: tpl.fixed, customSections: {}, mediaMap, sectionOverrides: emptySectionOverrides() })
    );
    return { html, out: sanitize(html) };
  };
  const sha = (s: string) => createHash('sha256').update(asMainWetColors(s)).digest('hex');

  it.each(Object.keys(MAIN))('%s: byte-identical when it has no symbols; otherwise only the symbols differ', (k) => {
    const { html, out } = printed(ctxs[k]);
    expect(SYMBOLS.filter((c) => html.includes(c)).join('')).toBe(MAIN[k].symbols);
    if (!MAIN[k].symbols) expect(sha(out)).toBe(MAIN[k].sha);
    else {
      expect(sha(out)).not.toBe(MAIN[k].sha);
      expect(sha(out.replace(/\u00B0/g, ' deg').replace(/\u0394/g, ' '))).toBe(MAIN[k].sha);
    }
  });
});

describe('print symbol class', () => {
  it('escapes characters that are special inside a character class', async () => {
    const { escapeClassChar } = await import('@/lib/om-print-acrobat');
    const chars = [']', '\\', '^', '-', 'a', '\u2192'];
    const re = new RegExp(`^[${chars.map(escapeClassChar).join('')}]$`, 'u');
    for (const c of chars) expect(re.test(c)).toBe(true);
    for (const c of ['b', '[', '\u2191']) expect(re.test(c)).toBe(false);
  });

  it('the arrow and degree rules removed from the ASCII step were unreachable', () => {
    // Left/right arrows and the degree sign are split out before the ASCII step runs.
    expect(printText('\u2190 \u2192 0\u00B0C')).toBe('\u2190 \u2192 0\u00B0C');
    expect(printText('a \u21d2 b \u2794 c \u279c d')).toBe('a -> b -> c -> d');
  });
});
