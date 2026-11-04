/**
 * TeX Gyre Adventor (GUST) for SERVER attach-publish Chromium render only.
 *
 * One-line revert: set SERVER_PUBLISH_FONT = 'century-gothic'.
 * Never injected into buildOmDocumentHtml / buildPrintCss — builder screen and
 * books without attachments stay on Century Gothic (freeze 31/31 unchanged).
 *
 * Body size stays 13 pt (OM_BODY_TYPO) — no size tuning.
 *
 * Files: public/fonts/adventor/texgyreadventor-{regular,bold,italic,bolditalic}.otf
 * License: public/fonts/adventor/GUST-FONT-LICENSE.txt
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Flip to 'century-gothic' to revert server publish to the legacy stack. */
export type ServerPublishFont = 'adventor' | 'century-gothic';
export const SERVER_PUBLISH_FONT: ServerPublishFont = 'adventor';

export const OM_ADVENTOR_FAMILY = 'TeX Gyre Adventor';

/**
 * Server stack when Adventor is on: Adventor, then URW Gothic (metric-compatible
 * Gothic family on many Linux hosts), then Century Gothic, then generic sans.
 */
export const SERVER_ADVENTOR_STACK =
  `'${OM_ADVENTOR_FAMILY}', 'URW Gothic', 'URW Gothic L', 'Century Gothic', CenturyGothic, sans-serif`;

export const SERVER_CENTURY_STACK = `'Century Gothic', CenturyGothic, sans-serif`;

export function serverPublishUsesAdventor(mode: ServerPublishFont = SERVER_PUBLISH_FONT): boolean {
  return mode === 'adventor';
}

export function serverPublishFontStack(mode: ServerPublishFont = SERVER_PUBLISH_FONT): string {
  return serverPublishUsesAdventor(mode) ? SERVER_ADVENTOR_STACK : SERVER_CENTURY_STACK;
}

const ADVENTOR_FILES: { file: string; weight: number; style: string }[] = [
  { file: 'texgyreadventor-regular.otf', weight: 400, style: 'normal' },
  { file: 'texgyreadventor-bold.otf', weight: 700, style: 'normal' },
  { file: 'texgyreadventor-italic.otf', weight: 400, style: 'italic' },
  { file: 'texgyreadventor-bolditalic.otf', weight: 700, style: 'italic' },
];

function adventorDir(): string {
  return join(process.cwd(), 'public', 'fonts', 'adventor');
}

/**
 * @font-face for the server Chromium document.
 * Prefers base64 data URLs (works with page.setContent; no network).
 * Falls back to origin `/fonts/adventor/…` when files are not on disk.
 */
export function serverAdventorFontFaceCss(
  origin = '',
  mode: ServerPublishFont = SERVER_PUBLISH_FONT
): string {
  if (!serverPublishUsesAdventor(mode)) return '';
  const dir = adventorDir();
  const faces: string[] = [];
  for (const { file, weight, style } of ADVENTOR_FILES) {
    const abs = join(dir, file);
    let src: string;
    if (existsSync(abs)) {
      const b64 = readFileSync(abs).toString('base64');
      src = `url('data:font/otf;base64,${b64}') format('opentype')`;
    } else {
      const base = `${origin.replace(/\/$/, '')}/fonts/adventor`;
      src = `url('${base}/${file}') format('opentype')`;
    }
    faces.push(
      `@font-face{font-family:'${OM_ADVENTOR_FAMILY}';src:${src};font-weight:${weight};font-style:${style};font-display:block;}`
    );
  }
  return faces.join('');
}

/**
 * Stronger than `#om-root td, #om-root th { font-family: Century Gothic !important }`
 * in shared print CSS — appended AFTER printCss in the server document only.
 */
export function serverPublishFontOverrideCss(mode: ServerPublishFont = SERVER_PUBLISH_FONT): string {
  const stack = serverPublishFontStack(mode);
  // html body #om-root beats #om-root td (0,1,1 vs 0,2,1) — add element+html for 0,2,2.
  return (
    `html body #om-root,` +
    `html body #om-root p,` +
    `html body #om-root h1,html body #om-root h2,html body #om-root h3,html body #om-root h4,` +
    `html body #om-root td,html body #om-root th,` +
    `html body #om-root span,html body #om-root li,html body #om-root div,html body #om-root strong,` +
    `html body #om-root a,html body #om-root label,html body #om-root button` +
    `{font-family:${stack} !important;}`
  );
}

/** @deprecated use serverPublishUsesAdventor */
export const OM_ADVENTOR_ENABLED = SERVER_PUBLISH_FONT === 'adventor';

/** @deprecated */
export function adventorFontFaceCss(origin = ''): string {
  return serverAdventorFontFaceCss(origin);
}

/** @deprecated */
export function adventorPrintFontStack(): string | null {
  return serverPublishUsesAdventor() ? SERVER_ADVENTOR_STACK : null;
}
