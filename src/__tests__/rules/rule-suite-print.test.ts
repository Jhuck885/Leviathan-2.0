// @vitest-environment jsdom
// Settled document rules, checked on every builder and book type through one fixture path
// (fixtures/rule-books.ts). RULES.md maps each rule id to its source.
import { afterAll, describe, expect } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import { builderEditState, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { majorHeadingsFromState } from '@/lib/om-major-headings';
import { emptyCover, renderCoverPageHtml } from '@/lib/om-front-matter';
import { idsForMajor } from '@/lib/om-hide-sections';
import { printedDocNumber } from '@/lib/om-unnumbered';
import { listXrefTargets, resolveXref } from '@/lib/om-xref';
import { OM_BODY_TYPO } from '@/lib/om-body-typo';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { PDFDocument } from 'pdf-lib';
import { RULE_KEYS, RULE_CASES, bodyNums, overridesOf, pageOrder, printOf, printed, ruleBook, text, tocNums, type Printed } from '../fixtures/rule-books';
import type { PrintBook } from '../fixtures/builder-print-cases';
import { ruleIt } from './rule-it';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const label = (key: string) => `${key} (${RULE_CASES[key].builder} / ${RULE_CASES[key].template})`;
const styleOf = (el: Element) => (el.getAttribute('style') || '').replace(/\s+/g, '').toLowerCase();
/** The same artwork may ship as a header crop (<name>_header.png); it is still the one logo. */
const logoId = (src: string | null | undefined) => String(src || '').replace(/_header(\.\w+)$/i, '$1');
const isNumbered = (doc: string) => /-REV[0-9A-Z.]+$/i.test(doc);

function headerLogos(p: Printed): string[] {
  return [...p.doc.querySelectorAll('.om-page-header img')].map((i) => logoId(i.getAttribute('src')));
}

/** Section numbers are 1, 2, 3 ... under every parent, with no gap. */
function gapsIn(nums: string[]): string[] {
  const seen = new Map<string, number[]>();
  for (const n of nums) {
    const parts = n.split('.');
    const parent = parts.slice(0, -1).join('.');
    const list = seen.get(parent) || [];
    list.push(parseInt(parts[parts.length - 1], 10));
    seen.set(parent, list);
  }
  const gaps: string[] = [];
  seen.forEach((list, parent) => {
    list.forEach((v, i) => {
      if (v !== i + 1) gaps.push(`${parent ? parent + '.' : ''}${v} (expected ${i + 1})`);
    });
  });
  return gaps;
}

const LINKS =
  '[https://www.example.com/a](https://www.example.com/a) [mailto:help@example.com](mailto:help@example.com) [tel:+1-555-0100](tel:+1-555-0100) [http://example.com](http://example.com)';

/** Each book once more with a chosen logo and typed links (R1 and R13 share this one print). */
const variants = new Map<string, Promise<Printed>>();
function variant(key: string): Promise<Printed> {
  if (!variants.has(key))
    variants.set(
      key,
      ruleBook(key).then((book) => {
        const id = Object.keys(book.fields).find((k) => /^s\d/.test(k)) || 's1';
        return printOf(key, {
          ...book,
          fields: { ...book.fields, [id]: LINKS },
          cover: { ...book.cover, logoDataUrl: PNG } as PrintBook['cover'],
        });
      }),
    );
  return variants.get(key) as Promise<Printed>;
}

function deleted(book: PrintBook, p: Printed, ids: string[]): PrintBook {
  const st = builderEditState(book.customSections as Record<number, CustomSection[]>, overridesOf(book));
  const e = hideSectionsEdit(p.tpl, st, ids);
  return {
    ...book,
    customSections: zipBuilderEdit(book.customSections as Record<number, CustomSection[]>, e, p.tpl.fixed),
    sectionOverrides: {
      ...overridesOf(book),
      numbers: e.numbers,
      hidden: e.hidden,
    },
  };
}

describe('R1 one logo from book start on the cover and every page header', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R1-default', key, `${label(key)}: the brand logo on the cover is the logo on every header`, async () => {
      const p = await printed(key);
      const cover = logoId(p.doc.querySelector('.om-cover-logo img')?.getAttribute('src'));
      expect(cover).toBeTruthy();
      expect(new Set(headerLogos(p))).toEqual(new Set([cover]));
    });
    ruleIt('R1-chosen', key, `${label(key)}: a logo chosen for the book is the logo on the cover and every header`, async () => {
      const p = await variant(key);
      expect(p.doc.querySelector('.om-cover-logo img')?.getAttribute('src')).toBe(PNG);
      expect(headerLogos(p).length).toBeGreaterThan(0);
      expect(new Set(headerLogos(p))).toEqual(new Set([PNG]));
    });
  }
});

describe('R13 link text never shows a URL scheme', () => {
  // Last reader of the variant prints: drop them so the rest of the file runs on half the heap.
  afterAll(() => variants.clear());
  for (const key of RULE_KEYS) {
    ruleIt('R13', key, label(key), async () => {
      const p = await variant(key);
      const anchors = [...p.doc.querySelectorAll('.om-body a[href]')].filter((a) => /example\.com|555-0100/.test(a.getAttribute('href') || ''));
      expect(anchors.length).toBe(4);
      anchors.forEach((a) => expect(text(a)).not.toMatch(/^(https?:\/\/|mailto:|tel:)/i));
    });
  }
});

describe('R2 front matter: cover (number last, no revision table), Revision History, TOC, then the document', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R2', key, label(key), async () => {
      const p = await printed(key);
      expect(pageOrder(p.doc)).toEqual(['cover', 'revision', 'toc', 'body']);
      const cover = p.doc.querySelector('.om-cover') as Element;
      expect(cover.querySelectorAll('table').length).toBe(0);
      expect(text(cover)).not.toMatch(/revision history/i);
      const leaves = [...cover.querySelectorAll('*')].filter((e) => !e.children.length && text(e));
      expect(leaves[leaves.length - 1]?.classList.contains('om-cover-number')).toBe(true);
      expect(text(p.doc.querySelector('.om-revision h2'))).toBe('Revision History');
      expect(p.doc.querySelector('.om-body .om-major-section')).toBeTruthy();
    });
  }
});

describe('R3 the document number prints verbatim everywhere; the header number is 11 pt', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R3', key, label(key), async () => {
      const p = await printed(key);
      const want = printedDocNumber(p.docNumber);
      if (isNumbered(p.docNumber)) expect(want).toBe(p.docNumber);
      expect(text(p.doc.querySelector('.om-cover-number'))).toBe(want);
      const headers = [...p.doc.querySelectorAll('.om-page-header .om-doc-number')];
      expect(headers.length).toBeGreaterThan(2);
      headers.forEach((h) => {
        expect(text(h)).toBe(want);
        expect(styleOf(h)).toContain('font-size:11pt');
      });
      if (isNumbered(p.docNumber)) expect(p.filename).toBe(`${p.docNumber}.pdf`);
      expect(p.css).toMatch(/#om-root \.om-doc-number \{[^}]*font-size: 11pt !important/);
      expect(p.css).toMatch(/\.om-print-thead-header \.om-doc-number \{[^}]*font-size: 11pt !important/);
    });
  }
  ruleIt('R3', 'no-prefix', 'a number typed without a division or MCI- prefix prints exactly as typed, with nothing added', () => {
    for (const n of ['ACME-PUMP-77-OMM-REV1.2', 'FLOBOY-CORTEX-OMM-REV0.1', 'X1-REV3']) expect(printedDocNumber(n)).toBe(n);
  });
});

describe('R4 one section-number source: nav, TOC, header bar, print and cross-references agree', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R4', key, label(key), async ({ verdict }) => {
      const p = await printed(key);
      const toc = tocNums(p.doc);
      const body = bodyNums(p.doc);
      const tocSet = new Set(toc);
      const bodySet = new Set(body);
      verdict(
        {
          extraInBody: body.filter((n) => !tocSet.has(n)),
          missingFromBody: toc.filter((n) => !bodySet.has(n)),
        },
        { extraInBody: [], missingFromBody: [] },
      );
      expect(body.filter((n) => tocSet.has(n))).toEqual(toc);
      const model = {
        fixed: p.tpl.fixed,
        customSections: p.book.customSections as Record<number, CustomSection[]>,
        overrides: overridesOf(p.book),
        parentHeadings: p.tpl.parentHeadings,
      };
      const nav = listXrefTargets(model);
      const navNums = nav.map((t) => t.num).filter((n) => tocSet.has(n));
      expect(navNums).toEqual(toc.filter((n) => nav.some((t) => t.num === n)));
      const bar = majorHeadingsFromState({
        tpl: p.tpl,
        customSections: model.customSections,
        sectionOverrides: model.overrides,
      }).map((h) => h.num.replace(/\.0$/, ''));
      expect(bar).toEqual(toc.filter((n) => !n.includes('.')));
      nav.forEach((t) => {
        const heading = p.doc.querySelector(`.om-body [data-sec="${t.num}"]`);
        if (!heading) return;
        expect(text(heading).startsWith(`${resolveXref(t.id, model).label} `) || text(heading).startsWith(`Section ${t.num}`)).toBe(true);
      });
    });
  }
});

describe('R5 deleted sections are gone everywhere and the rest renumber with no gaps', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R5', key, label(key), async ({ verdict }) => {
      const base = await printed(key);
      const majors = [...new Set(base.tpl.fixed.map(([, , num]) => parseInt(num, 10)))].filter((m) => tocNums(base.doc).includes(String(m)));
      if (majors.length < 2) return;
      const gone = base.tpl.fixed.find(([, , num]) => num === String(majors[0]))?.[3] || '';
      const book = deleted(base.book, base, idsForMajor(base.tpl.fixed, majors[0]));
      const p = printOf(key, book);
      const toc = tocNums(p.doc);
      expect(toc.length).toBeLessThan(tocNums(base.doc).length);
      const titles = [...p.doc.querySelectorAll('.om-toc .toc-title')].map(text);
      if (gone) expect(titles).not.toContain(gone);
      const nav = listXrefTargets({
        fixed: p.tpl.fixed,
        customSections: book.customSections as Record<number, CustomSection[]>,
        overrides: overridesOf(book),
        parentHeadings: p.tpl.parentHeadings,
      });
      verdict(
        {
          tocGaps: gapsIn(toc),
          bodyGaps: gapsIn(bodyNums(p.doc)),
          navGaps: gapsIn(nav.map((t) => t.num)),
        },
        { tocGaps: [], bodyGaps: [], navGaps: [] },
      );
    });
  }
});

describe('R7 every table header is bold and centred', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R7', key, label(key), async () => {
      const p = await printed(key);
      const ths = [...p.doc.querySelectorAll('th')];
      expect(ths.length).toBeGreaterThan(0);
      ths.forEach((th) => {
        expect(styleOf(th)).toContain('font-weight:700');
        expect(styleOf(th)).toContain('text-align:center');
      });
    });
  }
});

describe('R8 revision page tables: ALL CAPS, no blank rows, every cell on one line', () => {
  const revCells = (p: Printed) => [...p.doc.querySelectorAll('.om-revision table td')];
  for (const key of RULE_KEYS) {
    ruleIt('R8-blank-rows', key, `${label(key)}: no blank rows`, async () => {
      const p = await printed(key);
      const rows = [...p.doc.querySelectorAll('.om-revision table tr')];
      expect(rows.length).toBeGreaterThan(1);
      rows.forEach((r) => expect(text(r)).not.toBe(''));
    });
    ruleIt('R8-caps', key, `${label(key)}: headers and cells print in capitals`, async ({ verdict }) => {
      const p = await printed(key);
      const words = [...p.doc.querySelectorAll('.om-revision table th'), ...revCells(p)].map(text).filter(Boolean);
      expect(words.length).toBeGreaterThan(4);
      verdict(
        words.filter((w) => w !== w.toUpperCase()),
        [],
      );
    });
    ruleIt('R8-one-line', key, `${label(key)}: cells never wrap`, async ({ verdict }) => {
      const p = await printed(key);
      const cells = revCells(p);
      expect(cells.length).toBeGreaterThan(2);
      const wrapping = cells.filter((td) => !styleOf(td).includes('white-space:nowrap')).length;
      verdict(wrapping === 0 ? 'no cell wraps' : wrapping === cells.length ? 'every cell wraps' : `${wrapping} of ${cells.length} cells wrap`, 'no cell wraps');
      expect(p.css).toMatch(/\.om-revision table:not\(\.om-print-shell\):not\(\.om-cover-frame\) td[^{]*\{\s*white-space: nowrap !important;/);
    });
    ruleIt('R8-wording', key, `${label(key)}: the exact status and column words`, async ({ verdict }) => {
      const p = await printed(key);
      const all = text(p.doc.querySelector('.om-revision'));
      expect(all).toContain('Revision History');
      const history = p.doc.querySelector('.om-revision table');
      verdict(
        {
          headers: [...(history?.querySelectorAll('th') || [])].map(text),
          missing: ['ISSUED FOR REVIEW', 'ISSUED FOR APPROVAL', 'DESCRIPTION OF CHANGE'].filter((w) => !all.includes(w)),
          printsIssueFor: all.includes('ISSUE FOR APPROVAL'),
        },
        { headers: ['ISSUE', 'REVISION', 'DATE', 'REVISED SECTIONS', 'DESCRIPTION OF CHANGE'], missing: [], printsIssueFor: false },
      );
    });
  }
});

describe('R9 Century Gothic on every page, symbols kept', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R9-font', key, label(key), async () => {
      const p = await printed(key);
      [...p.doc.querySelectorAll('.om-page, .om-body, table')].forEach((el) => {
        if (/font-family/.test(styleOf(el))) expect(styleOf(el)).toMatch(/font-family:'centurygothic'/);
      });
      expect(p.css).toMatch(/#om-root \.om-doc-number \{[^}]*font-family: 'Century Gothic'/);
      const families = [...p.css.matchAll(/font-family:\s*([^;!}]+)/g)].map((m) => m[1].trim());
      expect(families.filter((f) => !/^'Century Gothic'/.test(f))).toEqual([]);
    });
  }
});

describe('R10 body text is 13, the same in the builder and in print', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R10', key, label(key), async () => {
      const p = await printed(key);
      expect(OM_BODY_TYPO.bodyPx).toBe(13);
      expect(p.css).toMatch(/font-size: 13px; line-height: 1\.45/);
      const body = p.doc.querySelector('.om-body .om-indent');
      if (body) expect(styleOf(body)).not.toMatch(/font-size:(?!var\(--om-body-px,13px\))/);
    });
  }
});

describe('R11 every level 1 section starts a new page', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R11', key, label(key), async () => {
      const p = await printed(key);
      const l1 = [...p.doc.querySelectorAll('.om-body h2.om-major-heading')];
      expect(l1.length).toBeGreaterThan(0);
      l1.forEach((h) => {
        const sec = h.closest('.om-major-section') as Element;
        expect(sec).toBeTruthy();
        expect(styleOf(sec)).toContain('break-before:page');
        expect(sec.querySelector('h2.om-major-heading, h3[data-sec], h4[data-sec]')).toBe(h);
      });
    });
  }
});

describe('R12 the cover is always one page', () => {
  const long = {
    ...emptyCover(),
    projectTitle: 'City of Extremely Long Project Site Name Municipal Water Reclamation Facility Pump Station Phase Two Expansion',
    systemSpecs: '9999 GPM @ 999 PSI · Dual VFD · Redundant PLC · SCADA · Soft Start · Extended duty cycle rating for peak demand',
    bannerTitle: 'OPERATIONS AND MAINTENANCE MANUAL FOR THE EXTENDED LONG BANNER TITLE LINE',
    systemImageDataUrl: PNG,
    systemImageWidthPercent: 92,
  };
  for (const key of RULE_KEYS) {
    ruleIt('R12', key, label(key), async () => {
      const p = await printed(key);
      const clamp = p.doc.querySelector('.om-cover .om-cover-clamp') as Element;
      expect(styleOf(clamp)).toContain('max-height:10in');
      expect(styleOf(clamp)).toContain('overflow:hidden');
      expect(styleOf(p.doc.querySelector('.om-cover') as Element)).toContain('break-after:page');
      const html = renderCoverPageHtml(p.book.ctx as never, long as never);
      const bytes = await writeOmPdfBytes(html, 'Cover', {
        loadSymbolFont: () => Promise.resolve(null),
      });
      expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    });
  }
});

describe('R15 every section the TOC lists prints in the body', () => {
  for (const key of RULE_KEYS) {
    ruleIt('R15', key, label(key), async () => {
      const p = await printed(key);
      const body = new Set(bodyNums(p.doc));
      expect(tocNums(p.doc).filter((n) => !body.has(n))).toEqual([]);
    });
  }
  ruleIt(
    'R15-late-l1',
    'trt-ro-preset',
    'RO: Delete 1.0, then an added section at 1.6 set to level 1: every section the TOC lists still prints',
    async ({ verdict }) => {
      const base = await printed('trt-ro-preset');
      const list = ((base.book.customSections as Record<number, CustomSection[]>)[1] || []).slice();
      expect(list.length).toBe(9);
      const late: CustomSection = {
        ...list[0],
        id: 'late-l1',
        title: 'Late Level 1',
        level: 1,
        sectionNum: '1.6',
      };
      const after: PrintBook = {
        ...base.book,
        customSections: { ...base.book.customSections, 1: [...list, late] },
        sectionOverrides: {
          ...overridesOf(base.book),
          hidden: [...overridesOf(base.book).hidden, ...idsForMajor(base.tpl.fixed, 1)],
        },
      };
      const p = printOf('trt-ro-preset', after);
      const body = new Set(bodyNums(p.doc));
      const toc = tocNums(p.doc);
      expect(toc.length).toBeGreaterThan(9);
      verdict(
        toc.filter((n) => !body.has(n)),
        [],
      );
    },
  );
});
