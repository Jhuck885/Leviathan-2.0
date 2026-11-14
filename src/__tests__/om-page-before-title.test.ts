// @vitest-environment jsdom
// Title of a page before the sections: bold by default (builder, print HTML, Chrome PDF, text PDF) and rich
// text once edited, with the body's toolbar. Titles saved as plain text keep printing exactly what was typed.
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { applyRichStyle, formatRichTitle, nextFontSize, plainTitleReadsAsRich, visibleRichText } from '@/lib/om-rich-text';
import { migrateCustoms } from '@/lib/om-builder-model';
import { SoloPageCard } from '@/components/OmBuilderCanvas';
import type { CustomSection } from '@/components/OmSectionInsert';
import { atRevisionDate } from './fixtures/revision-date';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
const CTX: Record<'trt' | 'ps', Ctx> = {
  trt: { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx,
  ps: { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx,
};
const page = (over: Partial<CustomSection> = {}): CustomSection => ({
  id: 'pgnotice', sectionNum: '0', title: 'IMPORTANT NOTICE', content: 'Read this first.', level: 1, page: true, insertAfter: 'front', ...over,
});
const html = (ctx: Ctx, pages: CustomSection[]) => {
  const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: initialOmFields(ctx as never),
      fixed: tpl.fixed,
      customSections: pages.length ? { 0: pages } : {},
      mediaMap: initialOmMedia(ctx.projectType, null, false, ctx.psTemplateId, ctx.wetTemplateId, ctx.docType, ctx.documentNumber),
      sectionOverrides: emptySectionOverrides(),
    })
  );
};
const titleP = (doc: string) => {
  const el = new DOMParser().parseFromString(doc, 'text/html').querySelector('.om-solo-page > p');
  return el as HTMLElement | null;
};
const OLD_STYLE = 'text-align:center;font-weight:700;font-size:14px;margin:0 0 12px;color:#111;';
const NEW_STYLE = 'text-align:center;font-weight:700 !important;font-size:14px;margin:0 0 12px;color:#111;';

describe('page before the sections: print HTML title', () => {
  it('a plain title prints bold past the print <p> reset, escaped as before, for both brands', () => {
    for (const ctx of Object.values(CTX)) {
      const p = titleP(html(ctx, [page({ title: '  Notice & <Read> "first"  ' })]))!;
      expect(p.className).toBe('om-solo-title');
      expect(p.getAttribute('style')).toBe(NEW_STYLE);
      expect(p.innerHTML).toBe('Notice &amp; &lt;Read&gt; "first"');
    }
  });

  it('plain titles with literal markers, link syntax or markup keep printing exactly what was typed', () => {
    const literal = ['{b}Bold{/b} and {i}x{/i}', '[Spec](https://example.com/a)', '**Two** _under_ *one*', '{color:#FF0000}red{/color} {size:22}big{/size}', '{xref:s1} and {align:center}', '<img src=x onerror=alert(1)>'];
    for (const title of literal) {
      const p = titleP(html(CTX.trt, [page({ title })]))!;
      expect(p.textContent).toBe(title);
      expect(p.querySelector('strong,em,a,span,img,font')).toBeNull();
    }
  });

  it('a rich title prints its bold, italic, colour, size and links (brand link colour); hostile text stays text', () => {
    const rich = 'IMPORTANT {i}NOTICE{/i} {color:#C41230}read{/color} {size:22}now{/size} [Support](mailto:s@example.com)';
    const trt = titleP(html(CTX.trt, [page({ title: visibleRichText(rich), titleRich: rich })]))!;
    expect(trt.getAttribute('style')).toBe(NEW_STYLE);
    expect(trt.querySelector('em.om-i')!.textContent).toBe('NOTICE');
    expect(trt.querySelector('span.om-color')!.getAttribute('data-color')).toBe('#C41230');
    expect(trt.querySelector('span.om-size')!.getAttribute('data-size')).toBe('22');
    const a = trt.querySelector('a.om-link')!;
    expect([a.textContent, a.getAttribute('href')]).toEqual(['Support', 'mailto:s@example.com']);
    expect(a.getAttribute('style')).toContain('color:#1F58A5 !important');
    const ps = titleP(html(CTX.ps, [page({ titleRich: rich, title: visibleRichText(rich) })]))!;
    expect(ps.querySelector('a.om-link')!.getAttribute('style')).toContain('color:#00468B !important');
    const hostile = titleP(html(CTX.trt, [page({ titleRich: '{b}<script>alert(1)</script>{/b} [x](javascript:alert(1)) "q"' })]))!;
    expect(hostile.querySelector('script,a')).toBeNull();
    expect(hostile.textContent).toBe('<script>alert(1)</script> [x](javascript:alert(1)) "q"');
  });

  it('a rich title with several lines prints them with a break; an empty rich title prints no title', () => {
    expect(formatRichTitle('{b}One{/b}\n\n  {align:center}Two  ')).toBe('<strong class="om-b" style="font-weight:700">One</strong> <br>Two');
    const doc = html(CTX.trt, [page({ title: '', titleRich: '' })]);
    expect(titleP(doc)?.className || '').not.toBe('om-solo-title');
  });

  it('pages after a section keep their title markup; a book without a page before has no title change', () => {
    const after = titleP(html(CTX.trt, [page({ id: 'pgafter', insertAfter: '2', titleRich: '{i}x{/i}' })]))!;
    expect(after.className).toBe('');
    expect(after.getAttribute('style')).toBe(OLD_STYLE);
    expect(after.innerHTML).toBe('IMPORTANT NOTICE');
    for (const ctx of Object.values(CTX)) expect(html(ctx, [])).not.toContain('om-solo-title');
  });
});

describe('plain titles that read the same as rich text', () => {
  it('ordinary titles open in the rich editor; titles whose markers would change stay plain', () => {
    for (const t of ['IMPORTANT NOTICE', 'Notice & Warnings (read first)', 'Café – 50 °F ≥ 1/2"', 'A < B > C', '']) expect(plainTitleReadsAsRich(t)).toBe(true);
    for (const t of ['{b}x{/b}', '{xref:s1}', '[a](https://example.com)', '**x**', '_x_', '*x*', 'see https://example.com', '{color:#F00}x{/color}', '{size:22}x{/size}', '{u}x{/u}']) {
      expect(plainTitleReadsAsRich(t)).toBe(false);
    }
  });
});

describe('stored drafts', () => {
  it('a page keeps its rich title on load; a section never takes one', () => {
    const out = migrateCustoms({
      0: [{ id: 'pg1', sectionNum: '0', title: 'Bold', content: '', level: 1, page: true, insertAfter: 'front', titleRich: '{b}Bold{/b}' }],
      2: [{ id: 'c1', sectionNum: '2.5', title: 'Sec', content: '', level: 2, titleRich: '{b}x{/b}' }],
    });
    expect(out[0][0].titleRich).toBe('{b}Bold{/b}');
    expect(Object.values(out).flat().find((s) => s.id === 'c1')).not.toHaveProperty('titleRich');
    expect(migrateCustoms({ 0: [{ id: 'pg1', sectionNum: '0', title: 'Plain', content: '', level: 1, page: true, titleRich: 5 }] })[0][0]).not.toHaveProperty('titleRich');
  });
});

/** Each drawn string with the font resource and size it is drawn in. */
async function drawn(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  const out: { font: string; size: number; ink: string; x: number; y: number; text: string }[] = [];
  pdf.getPages().forEach((p) => {
    const contents = p.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/([\d. ]+?) rg\s*\/(\S+) ([\d.]+) Tf\s*[\d.]+ TL\s*1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)) {
        out.push({ font: m[2], size: Number(m[3]), ink: m[1].split(' ').map((v) => Number(v).toFixed(5)).join(' '), x: Number(m[4]), y: Number(m[5]), text: Buffer.from(m[6], 'hex').toString('latin1') });
      }
    });
  });
  return out;
}

describe('page before the sections: text PDF title', () => {
  it('draws the title in Helvetica-Bold at 10.5pt, centred, in the space a paragraph took; the body after it does not move', async () => {
    const mk = (title: string, cls: boolean) =>
      `<div class="om-solo-page"><p${cls ? ' class="om-solo-title"' : ''} style="x">${title}</p><div class="om-indent">Read this first.</div></div><p>After</p>`;
    const plain = await drawn(await writeOmPdfBytes(mk('IMPORTANT NOTICE', false), 'T'));
    const bold = await drawn(await writeOmPdfBytes(mk('IMPORTANT NOTICE', true), 'T'));
    expect(plain[0].font).toMatch(/^Helvetica-\d+$/);
    // Same line top; baseline shifts by (solo title 10.5pt − body backup pt). Body backup
    // is 12pt (was 10): title is 1.5pt smaller, so its baseline sits 1.5pt higher.
    expect(bold[0]).toMatchObject({ text: 'IMPORTANT NOTICE', size: 10.5, y: plain[0].y + 1.5 });
    expect(bold[0].font).toMatch(/^Helvetica-Bold-\d+$/);
    const f = await (await PDFDocument.create()).embedFont(StandardFonts.HelveticaBold);
    const width = Array.from('IMPORTANT NOTICE').reduce((w, c) => w + f.widthOfTextAtSize(c, 10.5), 0);
    expect(bold[0].x).toBeCloseTo(54 + (504 - width) / 2, 3);
    expect(bold.slice(1).map((d) => [d.text, d.y])).toEqual(plain.slice(1).map((d) => [d.text, d.y]));
  });

  it('a rich title with a link keeps the link colour and annotation in the WET text PDF', async () => {
    const doc = html(CTX.trt, [page({ titleRich: 'Call [Support](mailto:s@example.com)', title: 'Call Support' })]);
    const body = doc.slice(doc.indexOf('<div class="om-body"'));
    const bytes = await writeOmPdfBytes(body, 'T', { linkColor: '#1F58A5' });
    const d = await drawn(bytes);
    const at = d.findIndex((x) => x.text.startsWith('Call'));
    expect(d[at].font).toMatch(/^Helvetica-Bold-/);
    expect(d.slice(at, at + 2).map((x) => x.text.trim())).toEqual(['Call', 'Support']);
    const pdf = await PDFDocument.load(bytes);
    const uris = pdf.getPages().flatMap((p) => {
      const annots = p.node.Annots();
      return annots ? annots.asArray().map((r) => String((pdf.context.lookup(r, PDFDict).get(PDFName.of('A')) as PDFDict).get(PDFName.of('URI')))) : [];
    });
    expect(uris).toContain('(mailto:s@example.com)');
    expect(d[at + 1].ink).toBe('0.12157 0.34510 0.64706');
  });
});

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});
const mount = async (p: CustomSection, onPatch: (patch: Partial<CustomSection>) => void = () => {}) => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(
      createElement(SoloPageCard, {
        page: p, media: { images: [], tables: [], alerts: [] }, projectType: 'TRT', onMediaChange: () => {}, onPatch, onRemove: () => {}, onAddBeside: () => {},
      } as never)
    );
  });
  return host;
};
const titleEditor = (host: HTMLElement) => host.querySelectorAll<HTMLElement>('[contenteditable="true"]')[0];

describe('builder: SoloPageCard title', () => {
  it('page before: the title is a bold rich-text field with the body toolbar, showing the stored title', async () => {
    const host = await mount(page({ titleRich: '{i}Read{/i} first' }));
    expect(host.querySelector('input[placeholder="Optional title"]')).toBeNull();
    const ed = titleEditor(host);
    expect(ed.getAttribute('data-placeholder')).toBe('Optional title');
    expect(ed.className).toContain('font-bold');
    expect(ed.textContent).toBe('Read first');
    expect(ed.querySelector('em')?.textContent).toBe('Read');
    // Two editors (title, page text) sharing one toolbar slot.
    expect(host.querySelectorAll('[contenteditable="true"]').length).toBe(2);
  });

  it('an edit stores the marked title and its visible text', async () => {
    const patches: Partial<CustomSection>[] = [];
    const host = await mount(page({ title: 'Notice' }), (x) => patches.push(x));
    const ed = titleEditor(host);
    expect(ed.textContent).toBe('Notice');
    await act(async () => {
      ed.innerHTML = '<div><strong>Notice</strong> <em>now</em></div>';
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(patches.at(-1)).toEqual({ titleRich: '{b}Notice{/b} {i}now{/i}', title: 'Notice now' });
  });

  it('a plain title whose markers would change keeps the plain field (bold); pages after keep theirs', async () => {
    const patches: Partial<CustomSection>[] = [];
    const host = await mount(page({ title: '{b}literal{/b}' }), (x) => patches.push(x));
    const input = host.querySelector<HTMLInputElement>('input[placeholder="Optional title"]')!;
    expect(input.value).toBe('{b}literal{/b}');
    expect(input.className).toContain('font-bold');
    act(() => root?.unmount());
    root = null;
    const after = await mount(page({ insertAfter: '2', title: 'After' }));
    const plain = after.querySelector<HTMLInputElement>('input[placeholder="Optional title"]')!;
    expect(plain.value).toBe('After');
    expect(plain.className).toBe('w-full text-xs px-2 py-1 border border-gray-200 rounded mb-1');
  });
});

describe('title size steps start from the title size (14px)', () => {
  it('Larger goes up one step and Smaller down one; back at 14 it is stored as no size; body steps are unchanged', () => {
    expect([nextFontSize(null, 1, 14), nextFontSize(null, -1, 14)]).toEqual([16, 12]);
    expect([nextFontSize(16, -1, 14), nextFontSize(12, 1, 14), nextFontSize(12, -1, 14), nextFontSize(28, 1, 14), nextFontSize(16, 1, 14)]).toEqual([null, null, 12, 28, 18]);
    expect([nextFontSize(null, 1), nextFontSize(null, -1), nextFontSize(12, 1), nextFontSize(12, -1)]).toEqual([12, null, 14, null]);
    expect(applyRichStyle('IMPORTANT NOTICE', 0, 9, 'size', '+', 14)).toBe('{size:16}IMPORTANT{/size} NOTICE');
    expect(applyRichStyle('IMPORTANT NOTICE', 0, 9, 'size', '-', 14)).toBe('{size:12}IMPORTANT{/size} NOTICE');
    expect(applyRichStyle('{size:16}IMPORTANT{/size} NOTICE', 0, 9, 'size', '-', 14)).toBe('IMPORTANT NOTICE');
    expect(applyRichStyle('IMPORTANT NOTICE', 0, 9, 'size', '+')).toBe('{size:12}IMPORTANT{/size} NOTICE');
  });
});

describe('a title with part of it set regular', () => {
  const MARKED = '{b}IMPORTANT {/b}NOTICE';
  it('print HTML: only the bold marks are bold, for both brands; without the flag the whole title stays bold', () => {
    for (const ctx of Object.values(CTX)) {
      const p = titleP(html(ctx, [page({ titleRich: MARKED, title: 'IMPORTANT NOTICE', titleBoldMarks: true })]))!;
      expect(p.className).toBe('om-solo-title om-solo-marks');
      expect(p.getAttribute('style')).toBe('text-align:center;font-weight:400 !important;font-size:14px;margin:0 0 12px;color:#111;');
      expect(p.innerHTML).toBe('<strong class="om-b" style="font-weight:700">IMPORTANT </strong>NOTICE');
      const unflagged = titleP(html(ctx, [page({ titleRich: MARKED })]))!;
      expect([unflagged.className, unflagged.getAttribute('style')]).toEqual(['om-solo-title', NEW_STYLE]);
    }
  });

  it('a stored draft keeps the flag only on a page with a rich title', () => {
    const out = migrateCustoms({
      0: [
        { id: 'p1', sectionNum: '0', title: 'A B', content: '', level: 1, page: true, titleRich: '{b}A {/b}B', titleBoldMarks: true },
        { id: 'p2', sectionNum: '0', title: 'A', content: '', level: 1, page: true, titleBoldMarks: true },
        { id: 'p3', sectionNum: '0', title: 'A', content: '', level: 1, page: true, titleRich: 'A', titleBoldMarks: 'yes' },
      ],
    });
    expect(out[0].map((s) => s.titleBoldMarks)).toEqual([true, undefined, undefined]);
  });

  it('text PDF: Helvetica for the regular part, Helvetica-Bold for the rest, on one line; a regular link keeps its colour and link', async () => {
    const doc = html(CTX.trt, [page({ titleRich: '{b}IMPOR{/b}TANT {b}NOTICE{/b} [Support](mailto:s@example.com)', title: 'IMPORTANT NOTICE Support', titleBoldMarks: true })]);
    const body = doc.slice(doc.indexOf('<div class="om-body"'));
    const bytes = await writeOmPdfBytes(body, 'T', { linkColor: '#1F58A5' });
    const d = await drawn(bytes);
    const at = d.findIndex((x) => x.text.startsWith('IMPOR'));
    const run = d.slice(at, at + 4);
    expect(run.map((x) => [x.text, x.font.replace(/-\d+$/, '')])).toEqual([
      ['IMPOR', 'Helvetica-Bold'],
      ['TANT ', 'Helvetica'],
      ['NOTICE ', 'Helvetica-Bold'],
      ['Support', 'Helvetica'],
    ]);
    expect(new Set(run.map((x) => x.y)).size).toBe(1);
    expect(run[3].ink).toBe('0.12157 0.34510 0.64706');
    const pdf = await PDFDocument.load(bytes);
    const uris = pdf.getPages().flatMap((p) => {
      const annots = p.node.Annots();
      return annots ? annots.asArray().map((r) => String((pdf.context.lookup(r, PDFDict).get(PDFName.of('A')) as PDFDict).get(PDFName.of('URI')))) : [];
    });
    expect(uris).toContain('(mailto:s@example.com)');
    // Without the flag the same title is drawn all bold, as one line.
    const plain = await drawn(await writeOmPdfBytes(html(CTX.trt, [page({ titleRich: '{b}IMPOR{/b}TANT NOTICE' })]).slice(doc.indexOf('<div class="om-body"')), 'T'));
    const p0 = plain.find((x) => x.text.startsWith('IMPOR'))!;
    expect([p0.text, p0.font.replace(/-\d+$/, '')]).toEqual(['IMPORTANT NOTICE', 'Helvetica-Bold']);
  });
});

describe('page before the sections: text PDF title pieces sit end to end', () => {
  // Each piece is its own Tj, which does not kern, so the next piece starts at the unkerned width.
  const widths = async () => {
    const pdf = await PDFDocument.create();
    const f = { Helvetica: await pdf.embedFont(StandardFonts.Helvetica), 'Helvetica-Bold': await pdf.embedFont(StandardFonts.HelveticaBold) };
    // Titles are drawn at 10.5pt (print's 14px).
    return (text: string, font: string) => Array.from(text).reduce((w, c) => w + f[font.replace(/-\d+$/, '') as keyof typeof f].widthOfTextAtSize(c, 10.5), 0);
  };
  const pieces = async (titleRich: string, first: string) => {
    const doc = html(CTX.trt, [page({ titleRich, title: visibleRichText(titleRich), titleBoldMarks: true })]);
    const bytes = await writeOmPdfBytes(doc.slice(doc.indexOf('<div class="om-body"')), 'T', { linkColor: '#1F58A5' });
    const d = await drawn(bytes);
    const at = d.findIndex((x) => x.text.startsWith(first));
    const end = d.findIndex((x, i) => i > at && x.y !== d[at].y);
    return { bytes, run: d.slice(at, end < 0 ? undefined : end) };
  };
  const endToEnd = async (run: Awaited<ReturnType<typeof pieces>>['run']) => {
    const w = await widths();
    for (let i = 1; i < run.length; i += 1) expect(run[i].x).toBeCloseTo(run[i - 1].x + w(run[i - 1].text, run[i - 1].font), 3);
  };

  it("'AVATAR {b}To{/b}': To starts where the space after AVATAR ends", async () => {
    const { run } = await pieces('AVATAR {b}To{/b}', 'AVATAR');
    expect(run.map((x) => [x.text, x.font.replace(/-\d+$/, '')])).toEqual([
      ['AVATAR ', 'Helvetica'],
      ['To', 'Helvetica-Bold'],
    ]);
    await endToEnd(run);
  });

  it('IMPOR|TANT |NOTICE split: no piece overlaps the one before', async () => {
    const { run } = await pieces('{b}IMPOR{/b}TANT {b}NOTICE{/b}', 'IMPOR');
    expect(run.map((x) => x.text)).toEqual(['IMPOR', 'TANT ', 'NOTICE']);
    await endToEnd(run);
  });

  it("a linked word's link area ends at the unkerned width of its text", async () => {
    const { bytes, run } = await pieces('AVATAR {b}To{/b} [WAVE](https://example.com)', 'AVATAR');
    expect(run.map((x) => x.text)).toEqual(['AVATAR ', 'To ', 'WAVE']);
    await endToEnd(run);
    const w = await widths();
    const pdf = await PDFDocument.load(bytes);
    const rects = pdf.getPages().flatMap((p) => {
      const annots = p.node.Annots();
      return annots ? annots.asArray().map((r) => (pdf.context.lookup(r, PDFDict).get(PDFName.of('Rect')) as unknown as { asArray(): { asNumber(): number }[] }).asArray().map((n) => n.asNumber())) : [];
    });
    const wave = run[2];
    const rect = rects.find((r) => Math.abs(r[0] - wave.x) < 0.001)!;
    expect(rect[2]).toBeCloseTo(wave.x + w('WAVE', wave.font), 3);
  });
});

/** SoloPageCard that keeps its own page, as the builder does. */
function Live({ start, seen }: { start: CustomSection; seen: Partial<CustomSection>[] }) {
  const [p, setP] = useState(start);
  return createElement(SoloPageCard, {
    page: p, media: { images: [], tables: [], alerts: [] }, projectType: 'TRT', onMediaChange: () => {}, onRemove: () => {}, onAddBeside: () => {},
    onPatch: (patch: Partial<CustomSection>) => {
      seen.push(patch);
      setP((cur) => ({ ...cur, ...patch }));
    },
  } as never);
}
const mountLive = async (p: CustomSection, seen: Partial<CustomSection>[]) => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(Live, { start: p, seen }));
  });
  return host;
};
/** Select characters [a, b) of an editor's first line and let it remember the selection. */
const select = async (ed: HTMLElement, a: number, b: number) => {
  await act(async () => {
    ed.focus();
    ed.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  });
  const line = ed.querySelector<HTMLElement>('[data-om-line]')!;
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  const pos = (n: number): [Node, number] => {
    let left = n;
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const len = (t.nodeValue || '').length;
      if (left <= len) return [t, left];
      left -= len;
    }
    throw new Error('offset');
  };
  const r = document.createRange();
  r.setStart(...pos(a));
  walker.currentNode = line;
  r.setEnd(...pos(b));
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(r);
  await act(async () => {
    ed.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
};
/** The page-before card's shared toolbar slot, else the toolbar above the field. */
const toolbarOf = (ed: HTMLElement) => ed.closest('[id^="om-sec-"]')?.querySelector<HTMLElement>('[data-om-toolbar-slot]') ?? ed.parentElement!;
const pick = async (ed: HTMLElement, value: string) => {
  const s = toolbarOf(ed).querySelector<HTMLButtonElement>('[data-testid="format-menu-trigger"]')!;
  await act(async () => {
    s.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    s.click();
  });
  const item = document.querySelector<HTMLButtonElement>(`[data-format-id="${value}"]`)!;
  await act(async () => item.click());
};

describe('builder: title toolbar', () => {
  it('Format > Larger on the title goes to 16px and Smaller to 12px; the page text still starts at 12px', async () => {
    const seen: Partial<CustomSection>[] = [];
    const host = await mountLive(page(), seen);
    const [title, body] = [...host.querySelectorAll<HTMLElement>('[contenteditable="true"]')];
    expect(title.className).toContain('text-[14px]');
    await select(title, 0, 9);
    await pick(title, 'larger');
    expect(seen.at(-1)!.titleRich).toBe('{size:16}IMPORTANT{/size} NOTICE');
    await select(title, 10, 16);
    await pick(title, 'smaller');
    expect(seen.at(-1)!.titleRich).toBe('{size:16}IMPORTANT{/size} {size:12}NOTICE{/size}');
    await select(body, 0, 4);
    await pick(body, 'larger');
    expect(seen.at(-1)!.content).toBe('{size:12}Read{/size} this first.');
  });

  it('Bold is pressed on the default title; pressing it on a word sets that word regular, pressing again restores the default', async () => {
    const seen: Partial<CustomSection>[] = [];
    const host = await mountLive(page(), seen);
    const title = host.querySelectorAll<HTMLElement>('[contenteditable="true"]')[0];
    await select(title, 0, 0);
    const bold = () => toolbarOf(title).querySelector<HTMLButtonElement>('button[aria-label="Bold"]')!;
    expect(bold().getAttribute('aria-pressed')).toBe('true');
    expect(bold().className).toContain('border-[#1565A3] bg-[#EEF4FA] text-[#1565A3]');
    expect(toolbarOf(title).querySelector('[data-testid="format-menu-trigger"]')).not.toBeNull();
    await select(title, 10, 16);
    await act(async () => {
      bold().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      bold().click();
    });
    expect(seen.at(-1)).toEqual({ titleRich: '{b}IMPORTANT {/b}NOTICE', title: 'IMPORTANT NOTICE', titleBoldMarks: true });
    expect(title.className).toContain('font-normal');
    expect(title.querySelector('strong.om-b')!.textContent).toBe('IMPORTANT ');
    expect(bold().getAttribute('aria-pressed')).toBe('false');
    expect(bold().className).not.toContain('bg-[#EEF4FA]');
    // The regular word, bold again: the whole title is bold, so it goes back to bold by default.
    await select(title, 10, 16);
    await pick(title, 'bold');
    expect(seen.at(-1)).toEqual({ titleRich: 'IMPORTANT NOTICE', title: 'IMPORTANT NOTICE', titleBoldMarks: undefined });
    expect(title.className).toContain('font-bold');
    expect(bold().getAttribute('aria-pressed')).toBe('true');
  });

  it('Bold with nothing selected changes nothing; the page text has no Bold button', async () => {
    const seen: Partial<CustomSection>[] = [];
    const host = await mountLive(page(), seen);
    const [title, body] = [...host.querySelectorAll<HTMLElement>('[contenteditable="true"]')];
    await select(title, 3, 3);
    await act(async () => {
      toolbarOf(title).querySelector<HTMLButtonElement>('button[aria-label="Bold"]')!.click();
    });
    expect(seen.filter((x) => 'titleBoldMarks' in x && x.titleBoldMarks)).toEqual([]);
    expect(title.textContent).toBe('IMPORTANT NOTICE');
    await select(body, 0, 0);
    expect(toolbarOf(body).querySelector('[data-testid="format-menu-trigger"]')).not.toBeNull();
    expect(toolbarOf(body).querySelector('button[aria-label="Bold"]')).toBeNull();
  });

  it('one toolbar slot under the label, always there: title controls while the title has focus, else the page text controls', async () => {
    const host = await mountLive(page(), []);
    const card = host.querySelector<HTMLElement>('[id^="om-sec-"]')!;
    const [title, body] = [...host.querySelectorAll<HTMLElement>('[contenteditable="true"]')];
    const slot = card.querySelector<HTMLElement>('[data-om-toolbar-slot]')!;
    // Directly under the label row, before the title field.
    expect(slot.previousElementSibling!.textContent).toContain('Page before the sections');
    expect(slot.nextElementSibling!.contains(title)).toBe(true);
    expect(slot.className).toBe('min-h-[32px]');
    const formats = () => host.querySelectorAll('[data-testid="format-menu-trigger"]');
    const showing = () => (slot.querySelector('button[aria-label="Bold"]') ? 'title' : slot.querySelector('[data-testid="format-menu-trigger"]') ? 'body' : 'none');
    // Nothing focused: the page text controls, in the slot, and no other toolbar anywhere.
    expect(showing()).toBe('body');
    expect(formats().length).toBe(1);
    expect(title.parentElement!.querySelector('select')).toBeNull();
    expect(body.parentElement!.querySelector('select')).toBeNull();
    await act(async () => {
      title.focus();
    });
    expect(showing()).toBe('title');
    expect(formats().length).toBe(1);
    const bar = slot.firstElementChild as HTMLElement;
    expect(bar.className).toBe('flex items-center gap-1.5 mb-1 flex-wrap');
    expect(bar.querySelector('label')!.className).toContain('h-7 px-1.5');
    // Focus moving from the title to its own controls keeps them.
    const fmt = slot.querySelector<HTMLButtonElement>('[data-testid="format-menu-trigger"]')!;
    await act(async () => {
      fmt.focus();
    });
    expect(showing()).toBe('title');
    expect(slot.querySelector('[data-testid="format-menu-trigger"]')).toBe(fmt);
    await act(async () => {
      body.focus();
    });
    expect(showing()).toBe('body');
    await act(async () => {
      title.focus();
    });
    expect(showing()).toBe('title');
    await act(async () => {
      title.blur();
    });
    expect(showing()).toBe('body');
    expect(card.querySelectorAll('[data-om-toolbar-slot]')).toHaveLength(1);
    expect(card.querySelector('[data-om-toolbar-slot]')).toBe(slot);
    act(() => root?.unmount());
    root = null;
    // Pages after a section keep their own toolbars, above each field, with no slot.
    const after = await mountLive(page({ insertAfter: '2', title: 'After' }), []);
    expect(after.querySelector('[data-om-toolbar-slot]')).toBeNull();
    expect(after.querySelectorAll('[data-testid="format-menu-trigger"]').length).toBe(1);
  });

  it('N1: typing a marked title back to all bold clears the marks flag', async () => {
    const seen: Partial<CustomSection>[] = [];
    const host = await mountLive(page({ titleRich: '{b}IMPORTANT {/b}NOTICE', title: 'IMPORTANT NOTICE', titleBoldMarks: true }), seen);
    const title = host.querySelectorAll<HTMLElement>('[contenteditable="true"]')[0];
    expect(title.className).toContain('font-normal');
    // Still part regular: the flag stays.
    await act(async () => {
      title.innerHTML = '<div data-om-line=""><strong class="om-b">IMPORTANT </strong>NOT</div>';
      title.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(seen.at(-1)).toMatchObject({ title: 'IMPORTANT NOT', titleBoldMarks: true });
    // The regular part deleted: every character left is bold, so it is bold by default again.
    await act(async () => {
      title.innerHTML = '<div data-om-line=""><strong class="om-b">IMPORTANT </strong></div>';
      title.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(seen.at(-1)!.titleBoldMarks).toBeUndefined();
    expect(title.className).toContain('font-bold');
    // Bold by default again: a new unmarked line is bold too, so the flag stays off.
    await act(async () => {
      title.innerHTML = '<div data-om-line=""><strong class="om-b">A</strong></div><div data-om-line="">b</div>';
      title.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(seen.at(-1)).toMatchObject({ titleBoldMarks: undefined });
  });
});

describe('SuperGrok r1 review', () => {
  it('M2: a title on two lines is drawn on two lines in the text PDF, the body after it moves down one line', async () => {
    const one = html(CTX.trt, [page({ titleRich: 'IMPORTANT NOTICE', title: 'IMPORTANT NOTICE' })]);
    const two = html(CTX.trt, [page({ titleRich: 'IMPORTANT NOTICE\nREAD BEFORE INSTALLING', title: 'IMPORTANT NOTICEREAD BEFORE INSTALLING' })]);
    expect(titleP(two)!.innerHTML).toBe('IMPORTANT NOTICE <br>READ BEFORE INSTALLING');
    const d1 = await drawn(await writeOmPdfBytes(one.slice(one.indexOf('<div class="om-body"')), 'T'));
    const d2 = await drawn(await writeOmPdfBytes(two.slice(two.indexOf('<div class="om-body"')), 'T'));
    const a = d2.findIndex((x) => x.text.startsWith('IMPORTANT'));
    expect(d2.slice(a, a + 2).map((x) => [x.text.trim(), x.font.replace(/-\d+$/, '')])).toEqual([
      ['IMPORTANT NOTICE', 'Helvetica-Bold'],
      ['READ BEFORE INSTALLING', 'Helvetica-Bold'],
    ]);
    const lineGap = d2[a].y - d2[a + 1].y;
    expect(lineGap).toBeGreaterThan(10);
    const b1 = d1.find((x) => x.text.startsWith('This') || x.text.startsWith('Read'))!;
    const b2 = d2.find((x) => x.text === b1.text)!;
    expect(b1.y - b2.y).toBeCloseTo(lineGap, 5);
  });

  it('S1: the title toolbar has no Cross-ref, and a pasted reference stays out of the plain title', async () => {
    const seen: Partial<CustomSection>[] = [];
    const host = await mountLive(page(), seen);
    const title = host.querySelectorAll<HTMLElement>('[contenteditable="true"]')[0];
    await act(async () => {
      title.focus();
    });
    expect([...toolbarOf(title).querySelectorAll('button')].some((b) => /Cross-ref/.test(b.textContent || ''))).toBe(false);
    await act(async () => {
      title.innerHTML = '<div>See {xref:s1} now</div>';
      title.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(seen.at(-1)!.title).toBe('See  now');
    expect(seen.at(-1)!.titleRich).toContain('{xref:s1}');
  });

  it('S2: the plain title field drops a rich title, so print shows what was typed; a page given a rich title shows the rich field', async () => {
    const seen: Partial<CustomSection>[] = [];
    const host = await mountLive(page({ title: '{b}literal{/b}' }), seen);
    const input = host.querySelector<HTMLInputElement>('input[placeholder="Optional title"]')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, '{b}typed{/b}');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(seen.at(-1)).toEqual({ title: '{b}typed{/b}', titleRich: undefined, titleBoldMarks: undefined });
    const stale = { ...page({ titleRich: 'OLD', title: 'OLD' }), ...seen.at(-1) } as CustomSection;
    expect(titleP(html(CTX.trt, [stale]))!.textContent).toBe('{b}typed{/b}');
    act(() => root?.unmount());
    root = null;
    // Same card, page now with a rich title (a draft loaded under it): the rich field, not the plain one.
    const host2 = document.createElement('div');
    document.body.appendChild(host2);
    const props = (p: CustomSection) => ({ page: p, media: { images: [], tables: [], alerts: [] }, projectType: 'TRT', onMediaChange: () => {}, onPatch: () => {}, onRemove: () => {}, onAddBeside: () => {} }) as never;
    await act(async () => {
      root = createRoot(host2);
      root.render(createElement(SoloPageCard, props(page({ title: '{b}literal{/b}' }))));
    });
    expect(host2.querySelector('input[placeholder="Optional title"]')).not.toBeNull();
    await act(async () => {
      root!.render(createElement(SoloPageCard, props(page({ title: 'Now', titleRich: '{i}Now{/i}' }))));
    });
    expect(host2.querySelector('input[placeholder="Optional title"]')).toBeNull();
    expect(host2.querySelector('[contenteditable="true"] em')!.textContent).toBe('Now');
  });
});
