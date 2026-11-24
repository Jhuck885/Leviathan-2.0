// Shared book fixtures for the rule suite (src/__tests__/rules/): every builder and template case the
// print freeze covers (builder-print-cases.ts), plus a custom book built from added sections only.
// Numbers use the 9999997 test job; no book content from any database.
import type { CustomSection } from '@/components/OmSectionInsert';
import { brandTableBlue } from '@/lib/brand-logos';
import { brandProjectType } from '@/lib/om-brand-resolve';
import { addCustomEdit, builderEditState, zipBuilderEdit } from '@/lib/om-builder-edits';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { pageHeaderHtml } from '@/lib/om-front-matter';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { resolvePrintProjectType, printFilename } from '@/lib/om-page-layout';
import { getOmTemplate, type OmTemplateBundle } from '@/lib/om-template';
import { normalizeSectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { atRevisionDate } from './revision-date';
import { PRINT_CASES, printBook, type PrintBook, type PrintCase } from './builder-print-cases';

export type RuleCase = PrintCase & { addedSections?: boolean };

/** Every case the print freeze prints, plus a custom book: a blank book filled only with added sections. */
export const RULE_CASES: Record<string, RuleCase> = {
  ...PRINT_CASES,
  'custom-added-sections': {
    ...PRINT_CASES['ps-blank'],
    builder: 'Custom (added sections)',
    template: 'blank + added level 1 and level 2 sections',
    addedSections: true,
  },
};

export const RULE_KEYS = Object.keys(RULE_CASES);

export function templateFor(ctx: PrintBook['ctx']): OmTemplateBundle {
  const c = ctx as PrintBook['ctx'] & Record<string, unknown>;
  return getOmTemplate(String(c.projectType || ''), {
    wetTemplateId: c.wetTemplateId as string | undefined,
    psTemplateId: c.psTemplateId as string | undefined,
    documentNumber: c.documentNumber as string | undefined,
    docType: c.docType as string | undefined,
    wspTemplateId: c.wspTemplateId as string | undefined,
    blankDocument: c.blankDocument as boolean | undefined,
  } as never);
}

/** Add sections the way the builder's Add section does (addCustomEdit), one after another. */
export function withAddedSections(
  book: PrintBook,
  adds: { major: number; contextNum: string; level: 1 | 2 | 3 | 4; title: string; content?: string }[]
): PrintBook {
  const tpl = templateFor(book.ctx);
  let customSections = book.customSections as Record<number, CustomSection[]>;
  let overrides = overridesOf(book);
  for (const a of adds) {
    const st = builderEditState(customSections, overrides);
    const e = addCustomEdit(tpl.fixed, st, a);
    if ('refused' in e) throw new Error(`add refused: ${e.refused}`);
    customSections = zipBuilderEdit(customSections, e, tpl.fixed);
    overrides = { ...overrides, numbers: e.numbers, hidden: e.hidden };
  }
  return { ...book, customSections, sectionOverrides: overrides };
}

const books = new Map<string, Promise<PrintBook>>();

/** The stock book for a case, built once per test file; each caller gets its own copy. */
export async function ruleBook(key: string): Promise<PrintBook> {
  if (!books.has(key)) books.set(key, buildRuleBook(key));
  return structuredClone(await (books.get(key) as Promise<PrintBook>));
}

/** Just the print HTML (no DOM), for comparing two prints of the same book. */
export function printHtml(book: PrintBook): string {
  return atRevisionDate(() => buildOmDocumentHtml(book));
}

async function buildRuleBook(key: string): Promise<PrintBook> {
  const c = RULE_CASES[key];
  const book = await printBook(c);
  if (!c.addedSections) return book;
  return withAddedSections(book, [
    { major: 1, contextNum: '1', level: 2, title: 'Added Scope', content: 'Added scope text.' },
    { major: 1, contextNum: '1.1', level: 1, title: 'Added Equipment', content: 'Added equipment text.' },
    { major: 2, contextNum: '2', level: 2, title: 'Added Pumps', content: 'Added pumps text.' },
  ]);
}

export type Printed = {
  key: string;
  book: PrintBook;
  tpl: OmTemplateBundle;
  html: string;
  doc: Document;
  docNumber: string;
  header: string;
  css: string;
  filename: string;
};

export function printOf(key: string, book: PrintBook): Printed {
  const html = atRevisionDate(() => buildOmDocumentHtml(book));
  const docNumber = String(book.ctx.documentNumber || '');
  const filename = printFilename(docNumber);
  const brand = resolvePrintProjectType(brandProjectType(book.ctx), filename, html);
  return {
    key,
    book,
    tpl: templateFor(book.ctx),
    html,
    doc: new DOMParser().parseFromString(html, 'text/html'),
    docNumber,
    header: pageHeaderHtml(book.ctx.projectType, docNumber, book.ctx.wetTemplateId),
    css: buildPrintCss(brandTableBlue(brand), brand),
    filename,
  };
}

const cache = new Map<string, Promise<Printed>>();

/** The printed stock book for a case (cached: the suite reads it many times). */
export function printed(key: string): Promise<Printed> {
  if (!cache.has(key)) cache.set(key, ruleBook(key).then((b) => printOf(key, b)));
  return cache.get(key) as Promise<Printed>;
}

const SEC_HEADING = 'h2.om-major-heading[data-sec], h3[data-sec], h4[data-sec], h5[data-sec], h6[data-sec]';

/** Section numbers the TOC lists, in order. */
export function tocNums(doc: Document): string[] {
  return [...doc.querySelectorAll('.om-toc .toc-line[data-toc-sec]')].map((el) => el.getAttribute('data-toc-sec') || '');
}

/** Section numbers the printed body heads, in order. */
export function bodyNums(doc: Document): string[] {
  return [...doc.querySelectorAll(SEC_HEADING)]
    .filter((el) => !el.closest('.om-toc'))
    .map((el) => el.getAttribute('data-sec') || '');
}

/** Top-level page blocks in print order, by their role class. */
export function pageOrder(doc: Document): string[] {
  return [...doc.body.children].map((el) => {
    const cls = el.classList;
    if (cls.contains('om-cover')) return 'cover';
    if (cls.contains('om-revision')) return 'revision';
    if (cls.contains('om-toc')) return 'toc';
    if (cls.contains('om-major-section') || cls.contains('om-body')) return 'body';
    return `other:${el.tagName.toLowerCase()}.${[...cls].join('.')}`;
  });
}

export const text = (el: Element | null | undefined) => (el?.textContent || '').replace(/\s+/g, ' ').trim();

export function overridesOf(book: PrintBook): SectionOverrides {
  return normalizeSectionOverrides(book.sectionOverrides);
}
