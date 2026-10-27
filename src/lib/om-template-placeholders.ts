/**
 * The ABC placeholders the RO and WET templates seed, read from the template sources themselves.
 * "ABC" is also a real word ("ABC rotation", "ABC extinguisher"), so Check flags it only inside a
 * phrase a template seeds (for example "@ABC PSI" from the RO cover "XYZ GPM @ABC PSI").
 * Server only: it loads the RO Template snapshot (about 1 MB).
 */
import { loadRoTemplate } from './om-ro-template';
import { WET_OM_TEMPLATES } from './om-wet-templates';
import { wetOmTemplate } from './om-template';
import { WET_STANDARD_VERBIAGE } from './om-presets/wet-standard-verbiage';
import { WET_0544_LIVE } from './om-presets/wet-0544-live';
import { createAllWetAttachmentIndexes } from './om-presets/wet-attachment-index';
import { createWetPreventiveMaintenanceTable } from './om-presets/wet-pm-table';

const ABC = /\bABC\b/g;

/** Every string in a value, skipping pictures. */
function strings(v: unknown, out: string[] = [], key = ''): string[] {
  if (typeof v === 'string') {
    if (!/dataurl$/i.test(key) && !v.startsWith('data:')) out.push(v);
  } else if (Array.isArray(v)) v.forEach((x) => strings(x, out, key));
  else if (v && typeof v === 'object') Object.entries(v as Record<string, unknown>).forEach(([k, x]) => strings(x, out, k));
  return out;
}

/**
 * The seeded phrase around each ABC in a template string: the word that holds it and the word after
 * it ("XYZ GPM @ABC PSI" gives "@ABC PSI"), so the phrase still matches once the other values are
 * filled in and never matches ABC used as a word.
 */
export function abcPhrasesIn(texts: string[]): string[] {
  const out = new Set<string>();
  texts.forEach((text) => {
    for (const m of text.matchAll(ABC)) {
      const at = m.index || 0;
      const start = text.slice(0, at).search(/\S*$/);
      const rest = text.slice(at).match(/^\S*(?:[ \t]+\S+)?/);
      const phrase = text.slice(start, at) + (rest ? rest[0] : 'ABC');
      out.add(phrase.trim());
    }
  });
  // ABC on its own (or with only punctuation) is the real word too: never a phrase to flag.
  return [...out].filter((p) => !/^[^\w@]*ABC[^\w@]*$/.test(p)).sort();
}

/** The strings the RO and WET templates seed into a new book. */
export async function wetTemplateTexts(): Promise<string[]> {
  const ro = await loadRoTemplate();
  const out: string[] = [];
  strings({ fields: ro.fields, customSections: ro.customSections, mediaMap: ro.mediaMap, cover: ro.cover, sectionOverrides: ro.sectionOverrides }, out);
  strings(WET_STANDARD_VERBIAGE, out);
  strings(WET_0544_LIVE, out);
  strings(createAllWetAttachmentIndexes(), out);
  strings(createWetPreventiveMaintenanceTable(), out);
  WET_OM_TEMPLATES.forEach((t) => {
    const tpl = wetOmTemplate(t.id);
    strings(tpl.fixed, out);
    strings(tpl.parentHeadings, out);
  });
  return out;
}

let cached: Promise<string[]> | null = null;

/** The ABC phrases the RO and WET templates seed (read once per server process). */
export function seededAbcPhrases(): Promise<string[]> {
  if (!cached) {
    const load = wetTemplateTexts().then(abcPhrasesIn);
    cached = load;
    // A failed load is not kept: the next Check reads the templates again.
    load.catch(() => {
      if (cached === load) cached = null;
    });
  }
  return cached;
}
