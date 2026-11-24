// Header/cover logo test helpers. Each book type is a loop entry (fixtures/builder-print-cases.ts),
// so a rule suite can run the same checks over every builder.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { createHash } from 'node:crypto';

const png = (file: string) =>
  'data:image/png;base64,' + readFileSync(join(process.cwd(), 'public/branding', file)).toString('base64');

/** A brand logo path under public/ (e.g. /branding/x.png) as the PNG data URL it serves. */
export const publicPng = (path: string) => png(path.replace(/^\/branding\//, ''));

/** The FloBoy mark as a book's own cover logo (the logo chosen for a FloBoy Cortex book). */
export const FLOBOY_UPLOAD = png('MCI_FLOBOY_Primary_Logo.png');
/** A second chosen logo, for a change made part way through a book. */
export const MCI_UPLOAD = png('MCI_Primary_Red_Logo.png');

/** Every logo <img> src in a book's HTML or document: the cover's and each running header's. */
export function bookLogos(source: string | Document): { cover: string[]; headers: string[] } {
  const doc = typeof source === 'string' ? new DOMParser().parseFromString(source, 'text/html') : source;
  const srcs = (sel: string) => Array.from(doc.querySelectorAll<HTMLImageElement>(sel)).map((i) => i.getAttribute('src') || '');
  return {
    cover: srcs('.om-cover-logo img'),
    headers: srcs('.om-page-header img, .om-print-thead-header img'),
  };
}

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** sha256 of every image XObject stream in a PDF (the picture data itself, not its alt text). */
export async function pdfImageHashes(bytes: Uint8Array): Promise<Set<string>> {
  const pdf = await PDFDocument.load(bytes);
  const out = new Set<string>();
  for (const [, obj] of pdf.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream && obj.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')) out.add(sha(obj.contents));
  }
  return out;
}

/** The image stream hashes pdf-lib writes for one PNG data URL. */
export async function pngImageHashes(dataUrl: string): Promise<Set<string>> {
  const pdf = await PDFDocument.create();
  const img = await pdf.embedPng(Buffer.from(dataUrl.split(',')[1], 'base64'));
  pdf.addPage().drawImage(img, { x: 0, y: 0, width: 10, height: 10 });
  return pdfImageHashes(await pdf.save());
}
