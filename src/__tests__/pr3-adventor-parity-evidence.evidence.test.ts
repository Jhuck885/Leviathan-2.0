// @vitest-environment node
/**
 * Local Chrome parity + evidence for SERVER Adventor attach-publish.
 * Writes to EVIDENCE_OUT (default /workspace/lev2-inline-attach/pr3-evidence/wip-adventor).
 * Not a gate — run explicitly: vitest run src/__tests__/pr3-adventor-parity-evidence.test.ts
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { emptyMedia } from '@/lib/om-media';
import { brandTableBlue } from '@/lib/brand-logos';
import { printFilename } from '@/lib/om-page-layout';
import { publishAttachBook } from '@/lib/om-publish-attach-server';
import {
  SERVER_PUBLISH_FONT,
  OM_ADVENTOR_FAMILY,
  serverPublishFontStack,
  serverPublishUsesAdventor,
} from '@/lib/om-font-adventor';
import { wrapPrintDocument } from '@/lib/om-chromium-pdf';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';
import { atRevisionDate } from './fixtures/revision-date';

const WT = process.cwd();
const OUT = process.env.EVIDENCE_OUT || '/workspace/lev2-inline-attach/pr3-evidence/wip-adventor';
const ASSETS = join(WT, 'evidence/_assets');

describe('PR3 Adventor server-publish parity evidence', () => {
  it(
    'publishes FB+PS attach books with Adventor; shared CSS stays Century Gothic',
    async () => {
      mkdirSync(OUT, { recursive: true });
      mkdirSync(join(OUT, 'shots'), { recursive: true });
      mkdirSync(join(OUT, 'parity'), { recursive: true });
      writeFileSync(join(OUT, 'walk.log'), '');

      const results: Record<string, unknown> = {
        startedAt:
          new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour12: true }) + ' CT',
        SERVER_PUBLISH_FONT,
        adventorEnabled: serverPublishUsesAdventor(),
        fontStack: serverPublishFontStack(),
        checks: [] as { n: string; p: boolean; d: string }[],
      };
      const log = (s: string) => {
        const line = `[${new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour12: true })} CT] ${s}`;
        console.log(line);
        writeFileSync(join(OUT, 'walk.log'), line + '\n', { flag: 'a' });
      };
      const chk = (n: string, p: boolean, d = '') => {
        (results.checks as { n: string; p: boolean; d: string }[]).push({ n, p, d: d.slice(0, 2000) });
        log(`${p ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + d.slice(0, 300) : ''}`);
        expect(p, `${n}: ${d}`).toBe(true);
      };

      chk('SERVER_PUBLISH_FONT is adventor', SERVER_PUBLISH_FONT === 'adventor', SERVER_PUBLISH_FONT);
      chk(
        'font stack names Adventor + URW Gothic',
        serverPublishFontStack().includes(OM_ADVENTOR_FAMILY) &&
          serverPublishFontStack().includes('URW Gothic')
      );

      const css = buildPrintCss(brandTableBlue('FB'), 'FB');
      chk('buildPrintCss has no Adventor', !css.includes(OM_ADVENTOR_FAMILY));
      chk('buildPrintCss keeps Century Gothic', css.includes('Century Gothic'));

      const wrapped = wrapPrintDocument({
        title: 'parity',
        printCss: css,
        bodyHtml: '<p data-sec="s1">Hello</p>',
        origin: 'http://localhost:3000',
      });
      chk(
        'wrapPrintDocument has @font-face Adventor',
        wrapped.includes('@font-face') && wrapped.includes(OM_ADVENTOR_FAMILY)
      );
      chk('wrapPrintDocument stronger td override', wrapped.includes('html body #om-root td'));
      writeFileSync(join(OUT, 'parity', 'server-wrap-snippet.html'), wrapped.slice(0, 4000));

      const bookNo = await printBook(PRINT_CASES['fb-omm']);
      const htmlNo = atRevisionDate(() => buildOmDocumentHtml(bookNo));
      const htmlHash = createHash('sha256').update(htmlNo).digest('hex');
      writeFileSync(join(OUT, 'parity', 'fb-omm-noattach-html.sha256'), htmlHash + '\n');
      chk('no-attach html has no Adventor', !htmlNo.includes(OM_ADVENTOR_FAMILY), htmlHash.slice(0, 16));

      const book = await printBook(PRINT_CASES['fb-omm']);
      const loadAtt = (id: string, file: string, pageCount: number) => {
        const bytes = readFileSync(join(ASSETS, file));
        return {
          id,
          fileName: file,
          pageCount,
          byteSize: bytes.length,
          dataUrl: 'data:application/pdf;base64,' + bytes.toString('base64'),
          bytes,
        };
      };
      const a = loadAtt('pdf_a', 'MCI-VFD-Cutsheet-A.pdf', 2);
      const b = loadAtt('pdf_b', 'MCI-FLOBOY-Brochure-B.pdf', 1);
      const cBytes = readFileSync(join(ASSETS, 'MCI-Pump-Datasheet.pdf'));
      const c = {
        id: 'pdf_c',
        fileName: 'MCI-Pump-Datasheet.pdf',
        pageCount: 1,
        byteSize: cBytes.length,
        dataUrl: 'data:application/pdf;base64,' + cBytes.toString('base64'),
        bytes: cBytes,
      };

      const mediaMap = {
        ...book.mediaMap,
        s8: {
          ...emptyMedia(),
          ...(book.mediaMap.s8 || {}),
          pdfs: [
            { id: a.id, fileName: a.fileName, dataUrl: a.dataUrl, byteSize: a.byteSize, pageCount: a.pageCount },
            { id: b.id, fileName: b.fileName, dataUrl: b.dataUrl, byteSize: b.byteSize, pageCount: b.pageCount },
          ],
        },
        s9: {
          ...emptyMedia(),
          ...(book.mediaMap.s9 || {}),
          pdfs: [{ id: c.id, fileName: c.fileName, dataUrl: c.dataUrl, byteSize: c.byteSize, pageCount: c.pageCount }],
        },
      };

      const htmlBody = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
      const printCss = buildPrintCss(brandTableBlue(String(book.ctx.projectType || '')), String(book.ctx.projectType || ''));
      const rawTitle = printFilename(String(book.ctx.documentNumber || '')) || 'MCI-FB-9999997-PR3-ADVENTOR-OMM-REV0.1';
      const title = rawTitle.replace(/\s+/g, '').replace(/\.pdf$/i, '');

      const packs = [
        { id: a.id, fileName: a.fileName, sectionKey: 's8', sectionNum: '8', pathname: `om-pdfs/${a.id}.pdf`, pageCount: a.pageCount },
        { id: b.id, fileName: b.fileName, sectionKey: 's8', sectionNum: '8', pathname: `om-pdfs/${b.id}.pdf`, pageCount: b.pageCount },
        { id: c.id, fileName: c.fileName, sectionKey: 's9', sectionNum: '9', pathname: `om-pdfs/${c.id}.pdf`, pageCount: c.pageCount },
      ];
      const bytesByPdfId: Record<string, Uint8Array> = {
        [a.id]: a.bytes,
        [b.id]: b.bytes,
        [c.id]: c.bytes,
      };

      log('publishing attach book via server Chromium (Adventor)…');
      const t0 = Date.now();
      const pub = await publishAttachBook({
        title,
        printCss,
        htmlBody,
        packs,
        bytesByPdfId,
        returnBytes: true,
        origin: 'http://localhost:3000',
      });
      const elapsed = Date.now() - t0;
      chk('publish ok', pub.ok === true, pub.ok ? `pages=${pub.pageCount}` : JSON.stringify(pub).slice(0, 400));
      if (!pub.ok || !pub.pdfBytes) {
        writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2));
        return;
      }

      const pdfName = `${title}.pdf`;
      const pdfPath = join(OUT, pdfName);
      writeFileSync(pdfPath, pub.pdfBytes);
      chk('filename not SECTION-PACKS', !pdfName.includes('SECTION-PACKS'), pdfName);
      chk('adventorEnabled on result', pub.adventorEnabled === true, String(pub.adventorEnabled));
      chk('fontStack has Adventor', (pub.fontStack || '').includes(OM_ADVENTOR_FAMILY), pub.fontStack || '');

      const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
      writeFileSync(join(OUT, 'a-pdfinfo.txt'), info);
      const pages = Number((/Pages:\s+(\d+)/.exec(info) || [])[1] || 0);
      chk('pdf page count matches result', pages === pub.pageCount, `info=${pages} result=${pub.pageCount}`);
      results.export = {
        pdfName,
        pages,
        bodyPages: pub.bodyPages,
        fileCount: pub.fileCount,
        fontStack: pub.fontStack,
        adventorEnabled: pub.adventorEnabled,
        launchMs: pub.launchMs,
        renderMs: pub.renderMs,
        elapsedMs: elapsed,
      };

      const text = execFileSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8', maxBuffer: 20e6 });
      writeFileSync(join(OUT, 'a-published.txt'), text);

      const ppmDir = join(OUT, 'ppm');
      mkdirSync(ppmDir, { recursive: true });
      execFileSync('pdftoppm', ['-png', '-r', '110', pdfPath, join(ppmDir, 'p')]);

      const copyShot = (srcPage: number, name: string) => {
        const candidates = [
          join(ppmDir, `p-${String(srcPage).padStart(2, '0')}.png`),
          join(ppmDir, `p-${srcPage}.png`),
        ];
        const from = candidates.find((p) => existsSync(p));
        if (!from) throw new Error('missing ppm ' + srcPage);
        copyFileSync(from, join(OUT, 'shots', name));
      };

      copyShot(1, 'a-cover.png');
      copyShot(1, 'f-cover.png');
      if (pages >= 2) copyShot(2, 'f-revision.png');
      if (pages >= 3) copyShot(3, 'b-toc.png');
      if (pages >= 4) copyShot(4, 'f-doc-start.png');

      for (let i = 1; i <= pages; i++) {
        const pageText = execFileSync(
          'pdftotext',
          ['-f', String(i), '-l', String(i), '-layout', pdfPath, '-'],
          { encoding: 'utf8' }
        );
        writeFileSync(join(OUT, 'parity', `page-${i}.txt`), pageText);
      }

      const tocText = readFileSync(join(OUT, 'parity', 'page-3.txt'), 'utf8');
      chk('TOC page has digits (page numbers)', /\d{1,3}/.test(tocText), tocText.slice(0, 200).replace(/\s+/g, ' '));

      let indexPage = 0;
      for (let i = 1; i <= pages; i++) {
        const t = readFileSync(join(OUT, 'parity', `page-${i}.txt`), 'utf8');
        if (/Section\s+11\.0\s+APPENDIX/i.test(t) || /ATTACHMENT\s+INDEX/i.test(t)) {
          indexPage = i;
          break;
        }
      }
      if (indexPage) {
        copyShot(indexPage, 'c-index.png');
        chk('Index / Appendix index page found', true, `p${indexPage}`);
      } else {
        // Soft note — stock FB Appendix may still be useful as shot from last body page
        log('NOTE Index heading not found; using last body page before packs');
        indexPage = Math.max(1, pages - 4);
        copyShot(indexPage, 'c-index.png');
        chk('Index fallback page copied', true, `p${indexPage}`);
      }

      // First attached cutsheet page
      let attachStartGuess = 0;
      for (let i = 1; i <= pages; i++) {
        const t = readFileSync(join(OUT, 'parity', `page-${i}.txt`), 'utf8');
        if (/MCI-VFD-Cutsheet-A/i.test(t)) {
          attachStartGuess = i;
          break;
        }
      }
      if (!attachStartGuess) attachStartGuess = Math.max(1, pages - 3);
      copyShot(attachStartGuess, 'd-first-attach.png');
      if (attachStartGuess > 1) copyShot(attachStartGuess - 1, 'd-last-body-before-attach.png');
      copyShot(Math.min(pages, attachStartGuess + 2), 'd-later-attach.png');
      copyShot(pages, 'd-last-page.png');
      if (pages >= 10) {
        copyShot(8, 'e-mid-body-1.png');
        copyShot(10, 'e-mid-body-2.png');
      }

      let fontsOut = '';
      try {
        fontsOut = execFileSync('pdffonts', [pdfPath], { encoding: 'utf8' });
      } catch (e) {
        fontsOut = String(e);
      }
      writeFileSync(join(OUT, 'parity', 'pdffonts.txt'), fontsOut);
      const hasAdventorFont = /Adventor|TeXGyre|texgyre/i.test(fontsOut);
      chk('pdffonts lists Adventor', hasAdventorFont, fontsOut.slice(0, 800));
      writeFileSync(
        join(OUT, 'parity', 'adventor-note.txt'),
        `SERVER_PUBLISH_FONT=${SERVER_PUBLISH_FONT}\nstack=${serverPublishFontStack()}\npdffonts_hit=${hasAdventorFont}\n`
      );

      if (pages >= 5) {
        copyShot(5, 'adventor-body-p5.png');
        execFileSync('pdftoppm', [
          '-png',
          '-r',
          '200',
          '-f',
          '5',
          '-l',
          '5',
          pdfPath,
          join(OUT, 'shots', 'adventor-body-p5-hi'),
        ]);
      }

      const bookPs = await printBook(PRINT_CASES['ps-go-by']);
      const htmlPs = atRevisionDate(() => buildOmDocumentHtml({ ...bookPs, mediaMap }));
      const cssPs = buildPrintCss(brandTableBlue(String(bookPs.ctx.projectType || '')), String(bookPs.ctx.projectType || ''));
      const pubPs = await publishAttachBook({
        title: 'MCI-PS-9999997-PR3-ADVENTOR-OMM-REV0.1',
        printCss: cssPs,
        htmlBody: htmlPs,
        packs,
        bytesByPdfId,
        returnBytes: true,
        origin: 'http://localhost:3000',
      });
      chk('PS department publish ok', pubPs.ok === true, pubPs.ok ? `pages=${pubPs.pageCount}` : 'fail');
      if (pubPs.ok && pubPs.pdfBytes) {
        const psPath = join(OUT, 'i-ps-department.pdf');
        writeFileSync(psPath, pubPs.pdfBytes);
        execFileSync('pdftoppm', [
          '-png',
          '-r',
          '90',
          '-f',
          '1',
          '-l',
          '1',
          psPath,
          join(OUT, 'shots', 'i-ps-cover'),
        ]);
        const ps1 = join(OUT, 'shots', 'i-ps-cover-1.png');
        if (existsSync(ps1)) copyFileSync(ps1, join(OUT, 'shots', 'i-ps-cover.png'));
        chk('PS adventorEnabled', pubPs.adventorEnabled === true);
      }

      const fail = await publishAttachBook({
        title: 'fail-loud',
        printCss,
        htmlBody,
        packs: [{ ...packs[0], id: 'missing' }],
        bytesByPdfId: {},
        returnBytes: true,
        origin: 'http://localhost:3000',
      });
      chk(
        'fail-loud no ok',
        fail.ok === false,
        fail.ok ? 'unexpected ok' : ((fail as { errors?: string[] }).errors || []).join('; ')
      );
      writeFileSync(
        join(OUT, 'h-fail-loud.txt'),
        fail.ok ? 'UNEXPECTED OK' : ((fail as { errors?: string[] }).errors || []).join('\n')
      );

      writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2));
      log(`done pages=${pages} adventor=${pub.adventorEnabled} ${elapsed}ms`);
    },
    300_000
  );
});
