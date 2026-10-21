// @vitest-environment jsdom
// Title of a page before the sections: bold by default (builder, print HTML, Chrome PDF, text PDF) and rich
// text once edited, with the body's toolbar. Titles saved as plain text keep printing exactly what was typed.
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { formatRichTitle, plainTitleReadsAsRich, visibleRichText } from '@/lib/om-rich-text';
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
  const out: { font: string; size: number; ink: string; y: number; text: string }[] = [];
  pdf.getPages().forEach((p) => {
    const contents = p.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/([\d. ]+?) rg\s*\/(\S+) ([\d.]+) Tf\s*[\d.]+ TL\s*1 0 0 1 [\d.-]+ ([\d.-]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)) {
        out.push({ font: m[2], size: Number(m[3]), ink: m[1].split(' ').map((v) => Number(v).toFixed(5)).join(' '), y: Number(m[4]), text: Buffer.from(m[5], 'hex').toString('latin1') });
      }
    });
  });
  return out;
}

describe('page before the sections: text PDF title', () => {
  it('draws the title in Helvetica-Bold in the space a paragraph took; the body after it does not move', async () => {
    const mk = (title: string, cls: boolean) =>
      `<div class="om-solo-page"><p${cls ? ' class="om-solo-title"' : ''} style="x">${title}</p><div class="om-indent">Read this first.</div></div><p>After</p>`;
    const plain = await drawn(await writeOmPdfBytes(mk('IMPORTANT NOTICE', false), 'T'));
    const bold = await drawn(await writeOmPdfBytes(mk('IMPORTANT NOTICE', true), 'T'));
    expect(plain[0].font).toMatch(/^Helvetica-\d+$/);
    expect(bold[0]).toMatchObject({ text: 'IMPORTANT NOTICE', size: 10, y: plain[0].y });
    expect(bold[0].font).toMatch(/^Helvetica-Bold-\d+$/);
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
    // Two editors (title, page text), each with the same Format and Symbol menus.
    expect([...host.querySelectorAll('select[aria-label="Format"]')].length).toBe(2);
    expect([...host.querySelectorAll('select[aria-label="Symbol"]')].length).toBe(2);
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
