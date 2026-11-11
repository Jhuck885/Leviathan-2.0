import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { printedDocNumber } from '@/lib/om-unnumbered';
import { pageHeaderHtml, renderCoverPageHtml, emptyCover } from '@/lib/om-front-matter';

/** Walk src/ (skip node_modules / fixtures dumps) for banned composer names. */
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(name)) out.push(p);
  }
  return out;
}

const BANNED = [
  'coverProjectNumberLine',
  'coverExtraLineHtml',
  'composeCoverNumber',
  'composeProjectNumberLine',
  'coverNumberLine',
];

describe('cover number composers gone / unused for display', () => {
  it('rg-equivalent: banned composers do not appear under src/', () => {
    const root = join(process.cwd(), 'src');
    const hits: { file: string; name: string; line: number; text: string }[] = [];
    for (const file of walk(root)) {
      // Allow this test file to name them.
      if (file.endsWith('cover-composers-gone.test.ts')) continue;
      const lines = readFileSync(file, 'utf8').split(/\n/);
      lines.forEach((text, i) => {
        for (const name of BANNED) {
          if (text.includes(name)) hits.push({ file, name, line: i + 1, text: text.trim() });
        }
      });
    }
    expect(hits, JSON.stringify(hits, null, 2)).toEqual([]);
  });

  it('coverProjectNumberLine export is gone; coverDocTypeCode may remain for non-display use', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/om-cover-project-number.ts'), 'utf8');
    expect(src).not.toMatch(/coverProjectNumberLine/);
    expect(src).toMatch(/export function coverDocTypeCode/);
  });
});

describe('verbatim number parity (field / cover / header)', () => {
  const cases = [
    'MCI-PS-9999997-OMM-REV0',
    'MCI-TRT-9999997-OMM-REV0.1',
    'FLOBOY-CORTEX-OMM-REV0.1',
    'FB-CTX-OMM-REV0.1',
    'MCI-CP-9999997-WSP-REV0',
    'MCI-ENG-9999997-PCN-REV0',
  ];
  for (const n of cases) {
    it(`${n}: cover === header === printedDocNumber (verbatim)`, () => {
      const want = printedDocNumber(n);
      expect(want).toBe(n);
      const header = pageHeaderHtml('PS', n);
      expect(header.replace(/<wbr>/g, "")).toContain(want);
      const cover = renderCoverPageHtml(
        { documentNumber: n, projectType: 'PS', projectNumber: '9999997', client: '', description: '' },
        { ...emptyCover(), projectTitle: 'Site', systemSpecs: '', numberLineAbove: 'SHOULD_NOT_PRINT', numberLineBelow: 'SHOULD_NOT_PRINT' }
      );
      expect(cover).toContain(want);
      expect(cover).not.toContain('SHOULD_NOT_PRINT');
      // Cover must keep the REV segment (old coverProjectNumberLine stripped it).
      if (/-REV/i.test(n)) expect(cover).toMatch(/REV[0-9A-Za-z.]+/);
    });
  }
});
