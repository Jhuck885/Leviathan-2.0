import { projectTypeFromDocumentNumber } from './om-cover-panel-brand';
import { isWetTemplateId } from './om-wet-templates';
import { parseDocumentNumber } from '@/domain/document-number';

/**
 * Unnumbered WET masters whose saved ctx carries no WET marker (projectType "PS", no
 * wetTemplateId), so the division rules alone would brand them Flowtronex. Listed by key so the
 * fix needs no write to the book. Branding only: the outline, numbering and content still follow
 * the saved ctx.
 */
export const WET_BRANDED_MASTER_DOC_NUMBERS: readonly string[] = ['UNNUMBERED-cnztfb3wvftg6ete7ccg'];

export function isWetBrandedMaster(documentNumber: unknown): boolean {
  const n = String(documentNumber || '').trim();
  return WET_BRANDED_MASTER_DOC_NUMBERS.includes(n);
}

/** A WET template id that names a WET outline (not the shared "blank"). */
export function namesWetOutline(wetTemplateId: unknown): boolean {
  const id = String(wetTemplateId || '');
  return id !== 'blank' && isWetTemplateId(id);
}

/** The brand inputs of a book's ctx. `workingOf` is read only; nothing here writes it. */
export interface BrandCtx {
  projectType?: string | null;
  documentNumber?: string | null;
  wetTemplateId?: string | null;
  workingOf?: string | null;
}

const BRAND_DIVISIONS = new Set(['PS', 'TRT', 'CP', 'FB', 'ENG']);

/** A division the brand may follow, upper-cased; '' for anything else. */
export function brandDivision(value: unknown): string {
  const d = String(value || '').trim().toUpperCase();
  return BRAND_DIVISIONS.has(d) ? d : '';
}

/**
 * The project type the brand follows: logos, colours, rules and the WET print CSS, in the builder
 * and in every print path. The outline, numbering and content steps follow the division instead.
 * Same as the division rules (a division in the number wins, then the division the register reads
 * from the number, then the saved projectType, then PS),
 * except that a book with no division in its number brands as WET (TRT) when it is a listed WET
 * master or a Working copy of one, or when its template is a WET outline and it has no saved
 * projectType. A saved "PS" with a WET template id is not rebranded: that id can be left over from
 * a division switch on a genuine PS book.
 */
/**
 * The division the register gives a number (parseDocumentNumber, the parser that wrote its register
 * row): FB for "FLOBOY-CORTEX-OMM-REV0.2", which the MCI-only division pattern does not read. '' for
 * an unnumbered key or a number the register cannot read.
 */
export function registerDivisionOf(documentNumber: unknown): string {
  const n = String(documentNumber || '').trim();
  if (!n) return '';
  return brandDivision(parseDocumentNumber(n)?.projectType);
}

export function brandProjectType(ctx: BrandCtx): string {
  const doc = String(ctx.documentNumber || '');
  const fromDoc = projectTypeFromDocumentNumber(doc);
  if (fromDoc) return fromDoc;
  const registered = registerDivisionOf(doc);
  if (registered) return registered;
  const explicit = String(ctx.projectType || '').trim().toUpperCase();
  if (explicit && explicit !== 'PS') return explicit;
  if (isWetBrandedMaster(doc) || isWetBrandedMaster(ctx.workingOf)) return 'TRT';
  if (!explicit && namesWetOutline(ctx.wetTemplateId)) return 'TRT';
  return explicit || 'PS';
}

/**
 * The brand a print or PDF export uses: the brand the builder resolved (brandProjectType), else the
 * saved project type, else a division found in the file name or the first part of the page, else PS.
 * The one resolver for every print path (preview, Generate PDF, the text-only fallback, layout).
 */
export function resolvePrintBrand(projectType: string | undefined, filename: string, htmlBody: string): string {
  const explicit = (projectType || '').trim().toUpperCase();
  if (explicit === 'TRT' || explicit === 'PS' || explicit === 'FB' || explicit === 'CP') return explicit;
  for (const src of [filename, htmlBody.slice(0, 8000)]) {
    const m = src.match(/MCI[\u2013\u2014-]([A-Z]{2,3})/i);
    if (m) return m[1].toUpperCase();
  }
  return explicit || 'PS';
}
