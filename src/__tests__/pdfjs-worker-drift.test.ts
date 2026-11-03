import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PDFJS_WORKER_SRC } from '@/lib/pdf-first-page-thumb';

const root = process.cwd();
const vendoredWorker = join(root, 'public/pdfjs/pdf.worker.min.mjs');
const packageWorker = join(root, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs');
const versionPin = join(root, 'public/pdfjs/PDFJS_VERSION');

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('pdfjs worker drift guard', () => {
  it('vendored public worker matches installed pdfjs-dist worker (sha256)', () => {
    const vendored = sha256File(vendoredWorker);
    const fromPackage = sha256File(packageWorker);
    expect(vendored).toBe(fromPackage);
  });

  it('PDFJS_VERSION equals installed pdfjs-dist package.json version', () => {
    const pinned = readFileSync(versionPin, 'utf8').trim();
    const installed = JSON.parse(
      readFileSync(join(root, 'node_modules/pdfjs-dist/package.json'), 'utf8')
    ).version as string;
    expect(pinned).toBe(installed);
    expect(installed).toBe('4.10.38');
  });

  it('runtime worker src is same-origin under /pdfjs', () => {
    expect(PDFJS_WORKER_SRC).toBe('/pdfjs/pdf.worker.min.mjs');
  });
});
