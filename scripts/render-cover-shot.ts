/**
 * Renders Letter-size cover HTML for Designer shots.
 * Run from wt root: ./node_modules/.bin/vite-node --config vitest.config.ts scripts/render-cover-shot.ts <outDir> [label]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { emptyCover, renderCoverPageHtml } from '../src/lib/om-front-matter';
import { buildPrintCss } from '../src/lib/om-pdf-export';
import { FTX_BRAND_BLUE } from '../src/lib/brand-logos';

const outDir = process.argv[2] || '/workspace/lev2-cover-hardcoded/shots';
const label = process.argv[3] || 'after';
mkdirSync(outDir, { recursive: true });

function page(coverHtml: string, projectType: string) {
  const css = buildPrintCss(FTX_BRAND_BLUE, projectType);
  return `<!doctype html><html><head><meta charset="utf-8"/>
<style>
@page { size: Letter; margin: 0.5in; }
html, body { margin: 0; padding: 0; background: #fff; }
body { width: 8.5in; min-height: 11in; }
${css}
</style></head><body>${coverHtml}</body></html>`;
}

const mciCtx = {
  documentNumber: 'MCI-PS-9999997-OMM-REV0',
  projectType: 'PS',
  projectNumber: '9999997',
  client: 'Freeze fixture',
  description: 'Freeze fixture',
  docType: 'OMM',
};
const fbCtx = {
  documentNumber: 'MCI-FB-9999997-OMM-REV0',
  projectType: 'FB',
  projectNumber: '9999997',
  client: 'Freeze fixture',
  description: 'Freeze fixture',
  docType: 'OMM',
};

const mciCover = { ...emptyCover(), projectTitle: '', systemSpecs: '1000 GPM @ 100 PSI', bannerTitle: '' };
const fbCover = { ...emptyCover(), projectTitle: '', systemSpecs: '', bannerTitle: '' };

writeFileSync(path.join(outDir, `mci-${label}.html`), page(renderCoverPageHtml(mciCtx as never, mciCover), 'PS'));
writeFileSync(path.join(outDir, `fb-${label}.html`), page(renderCoverPageHtml(fbCtx as never, fbCover), 'FB'));

if (label === 'after') {
  const longCover = {
    ...emptyCover(),
    projectTitle:
      'City of Extremely Long Project Site Name Municipal Water Reclamation Facility Pump Station Phase Two Expansion Project Title Line',
    systemSpecs:
      '9999 GPM @ 999 PSI · Dual VFD · Redundant PLC · SCADA · Soft Start · Extended duty cycle rating for continuous operation under peak summer demand',
    bannerTitle: 'OPERATIONS AND MAINTENANCE MANUAL FOR THE EXTENDED LONG BANNER TITLE LINE',
    systemImageWidthPercent: 92,
    numberLineAbove: '',
    numberLineBelow: '',
  };
  const longCtx = {
    documentNumber:
      'MCI–TRT-9999997–VERY-LONG-CLIENT-NAME-INDUSTRIES–VERY-LONG-DESCRIPTION-OF-THE-JOB-SITE–OMM–REV0.1',
    projectType: 'TRT',
    projectNumber: '9999997',
    client: 'VERY-LONG-CLIENT-NAME-INDUSTRIES',
    description: 'VERY-LONG-DESCRIPTION-OF-THE-JOB-SITE',
    docType: 'OMM',
  };
  writeFileSync(path.join(outDir, 'one-page-proof.html'), page(renderCoverPageHtml(longCtx as never, longCover), 'TRT'));
}

console.log('wrote', label, 'covers to', outDir);
