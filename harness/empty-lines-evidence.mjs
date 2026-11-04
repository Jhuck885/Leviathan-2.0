/**
 * Empty-lines Enter evidence (Lev2).
 * Creates uniquely named 9999997 books via POST /api/drafts/open-new (real app path),
 * types consecutive empty lines in a table cell AND a body section, save/reload/print.
 * Runs once against MAIN_BASE (before) and FIX_BASE (after).
 * Local DB only. Never opens protected books.
 */
import { createRequire } from 'module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const require = createRequire('/workspace/lev2-prod-evidence/adcc844/walk/package.json');
const { chromium } = require('playwright-core');
require('/workspace/Leviathan-2.0/node_modules/dotenv').config({
  path: '/workspace/lev2-empty-lines/.env.local',
});
const { PrismaClient } = require('/workspace/Leviathan-2.0/node_modules/@prisma/client');
const sharp = require('/workspace/Leviathan-2.0/node_modules/sharp');

const HEAD_FULL = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: '/workspace/lev2-empty-lines', encoding: 'utf8' }).trim();
const HEAD_SHORT = HEAD_FULL.slice(0, 7);
const OUT = process.env.EVIDENCE_OUT || path.join('/workspace/lev2-empty-lines/evidence', HEAD_SHORT);
const FIX_BASE = process.env.FIX_BASE || 'http://127.0.0.1:3457';
const MAIN_BASE = process.env.MAIN_BASE || 'http://127.0.0.1:3458';
const SIDE = process.env.SIDE || 'fix'; // fix at new head; main optional
const EMAIL = process.env.E2E_EMAIL || 'ship-e2e-local@motorcontrols.com';
const PW = readFileSync(
  existsSync('/workspace/lev2-landscape-l3/.e2e-pw')
    ? '/workspace/lev2-landscape-l3/.e2e-pw'
    : '/workspace/lev2-empty-lines/.pw',
  'utf8'
).trim();
const CHROME = process.env.CHROME_BIN || '/usr/bin/google-chrome';
const D = '\u2013';
const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const TAG = `EMPTYLINES${stamp}`;

const FORBIDDEN = [
  'UNNUMBERED-cnztfb3wvftg6ete7ccg',
  'cmvsuuiob0000l108yvcubekc',
  'cmvsuuipk0001l108vkf2eb44',
  'UNNUMBERED-qk7kvd2dgu985n9g9te1',
  'UNNUMBERED-9jrxuhyeqzem1t27rvt7',
  'UNNUMBERED-2vdxj3qspqwlnh8dmgpe',
  'MCI-TRT-0000562',
  'cmvfpdjaf0001ia08z8yh8xh3',
  'cmvpljp490000l108t5u8ola2',
  'FLORIS',
];

function assertSafe(n) {
  for (const f of FORBIDDEN) {
    if (String(n).includes(f)) throw new Error('forbidden: ' + f);
  }
}

mkdirSync(OUT, { recursive: true });

const log = { stamp, zone: 'America/Chicago', tag: TAG, steps: [], sides: {} };

const prisma = new PrismaClient();

async function freeBaseKey(baseKey) {
  // Only supersede our EMPTYLINES rivals; leave other 9999997 tests alone.
  const rivals = await prisma.documentRegisterEntry.findMany({
    where: { projectNumber: '9999997', docType: 'OMM', status: 'Current', baseKey },
  });
  for (const r of rivals) {
    if (!String(r.documentNumber).includes('EMPTYLINES') && !String(r.description || '').includes('EMPTYLINES')) {
      continue;
    }
    await prisma.documentRegisterEntry.update({
      where: { id: r.id },
      data: { status: 'Superseded', supersededBy: `FREE-FOR-${TAG}` },
    });
    log.steps.push({ superseded: r.documentNumber });
  }
}

async function wipeDoc(doc) {
  assertSafe(doc);
  await prisma.documentRegisterEntry.deleteMany({ where: { documentNumber: doc } });
  await prisma.omManualDraft.deleteMany({ where: { documentNumber: doc } });
}

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-popup-blocking'],
});

async function login(page, base) {
  await page.goto(base + '/login', { waitUntil: 'networkidle', timeout: 90000 });
  await page.fill('input[type="email"], input[name="email"]', EMAIL);
  await page.fill('input[type="password"], input[name="password"]', PW);
  await Promise.all([
    page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }),
    page.click('button[type="submit"]'),
  ]);
  log.steps.push({ loggedIn: base });
}

function brandFor(side) {
  // Official form: MCI–FB-9999997–CLIENT–DESC–OMM–REV0 (hyphen after type code)
  const doc = `MCI${D}FB-9999997${D}${TAG}${D}${side.toUpperCase()}${D}OMM${D}REV0`;
  assertSafe(doc);
  return {
    side,
    doc,
    projectType: 'FB',
    projectNumber: '9999997',
    client: TAG,
    description: `EMPTYLINES-${side}`,
    blankDocument: true,
    templateId: 'blank',
  };
}

async function openNewWithTable(page, brand) {
  const tableId = 'empty-lines-tbl';
  const openPayload = {
    documentNumber: brand.doc,
    ctx: {
      documentNumber: brand.doc,
      projectType: 'FB',
      projectNumber: '9999997',
      client: brand.client,
      description: brand.description,
      docType: 'OMM',
      docTypeName: 'O&M Manual',
      revision: '0',
      revisionLabel: 'REV0',
      blankDocument: true,
      templateId: 'blank',
    },
    fields: {
      // Blank intro field is s1 (introductionOnlyBundle).
      s1: 'Body start',
    },
    customSections: {},
    mediaMap: {
      s1: {
        images: [],
        alerts: [],
        pdfs: [],
        tables: [
          {
            id: tableId,
            title: 'Table 1-1 Empty-lines probe',
            headers: ['Possible Cause', 'Corrective Action'],
            colWidths: [50, 50],
            rows: [
              ['Cause start', 'Action start'],
              ['', ''],
            ],
            variant: 'grid',
          },
        ],
        blockOrder: [{ kind: 'table', id: tableId }],
      },
    },
    cover: {
      projectTitle: `Empty lines ${brand.side}`,
      systemSpecs: '9999997',
      logoWidthPercent: 48,
      systemImageWidthPercent: 70,
    },
    revisionRows: [
      {
        issue: '0',
        revision: '0',
        date: '11/04/2026',
        revisedSections: '',
        description: 'Empty-lines Enter evidence',
      },
    ],
    status: 'draft',
    savedAt: new Date().toISOString(),
  };

  const openRes = await page.evaluate(async (body) => {
    const r = await fetch('/api/drafts/open-new', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok, j };
  }, openPayload);
  if (!openRes.ok) throw new Error('open-new failed ' + JSON.stringify(openRes));
  log.steps.push({ openNew: brand.doc, status: openRes.status });
  return { openPayload, tableId };
}

async function openBuilder(page, base, doc) {
  await page.goto(base + '/dashboard', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate((d) => {
    localStorage.setItem('mci_om_load_from_server', d);
    localStorage.setItem('mci_om_server_known_' + d, '1');
    for (const p of ['mci_om_fields_', 'mci_om_customs_', 'mci_om_media_', 'mci_om_coverimg_', 'mci_om_draft_']) {
      localStorage.removeItem(p + d);
    }
  }, doc);
  await page.goto(base + '/om-builder?doc=' + encodeURIComponent(doc), {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction(
    () => {
      if (document.querySelector('textarea')) return true;
      if (document.querySelector('[contenteditable=true]')) return true;
      if (document.querySelector('#om-doc-strip')) return true;
      return false;
    },
    { timeout: 120000 }
  );
  await page.waitForTimeout(1000);
}

async function typeEnterProbe(page, selector, label) {
  const el = page.locator(selector).first();
  await el.waitFor({ state: 'visible', timeout: 60000 });
  await el.click();
  await el.fill('');
  // Type first line
  await page.keyboard.type('Line one', { delay: 20 });
  // Three Enter presses — on main cells the 2nd/3rd are stripped by serializeCell
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Line two', { delay: 20 });
  await page.waitForTimeout(400);
  const value = await el.evaluate((node) => {
    if (node instanceof HTMLTextAreaElement) return node.value;
    return node.innerText || node.textContent || '';
  });
  const newlines = (value.match(/\n/g) || []).length;
  return { label, value, newlines, hasTripleGap: /\n\n\n/.test(value) || (value.split('\n').length >= 4) };
}

async function saveViaApi(page, doc) {
  // Trigger the builder's Save if present; also POST current draft from server round-trip.
  const saveBtn = page.locator('button', { hasText: /^Save$/ }).first();
  if (await saveBtn.count()) {
    await saveBtn.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(800);
  }
  // Force server save of whatever the builder last wrote: re-fetch and POST
  const book = await page.evaluate(async (d) => {
    const r = await fetch('/api/drafts/' + encodeURIComponent(d));
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok, j };
  }, doc);
  if (!book.ok) throw new Error('reload draft failed ' + JSON.stringify(book));
  const draft = book.j.draft || book.j;
  // Prefer in-page state if the builder exposes it
  const live = await page.evaluate(() => {
    try {
      const w = window;
      return w.__OM_EVIDENCE_DRAFT__ || null;
    } catch {
      return null;
    }
  });
  const body = live || draft;
  const saveRes = await page.evaluate(async (payload) => {
    const r = await fetch('/api/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok, j };
  }, { ...body, documentNumber: doc });
  log.steps.push({ save: doc, ok: saveRes.ok, status: saveRes.status });
  return saveRes;
}

async function sideBySide(leftPath, rightPath, outPath, leftLabel, rightLabel) {
  const left = sharp(leftPath);
  const right = sharp(rightPath);
  const [lMeta, rMeta] = await Promise.all([left.metadata(), right.metadata()]);
  const h = Math.max(lMeta.height || 1, rMeta.height || 1);
  const lw = lMeta.width || 1;
  const rw = rMeta.width || 1;
  const pad = 48;
  const gap = 16;
  const canvasW = lw + rw + gap + 32;
  const canvasH = h + pad + 16;
  const svg = Buffer.from(
    `<svg width="${canvasW}" height="${pad}"><text x="16" y="28" font-size="18" font-family="sans-serif">${leftLabel}</text>` +
      `<text x="${lw + gap + 16}" y="28" font-size="18" font-family="sans-serif">${rightLabel}</text></svg>`
  );
  await sharp({
    create: { width: canvasW, height: canvasH, channels: 3, background: { r: 255, g: 255, b: 255 } },
  })
    .composite([
      { input: svg, top: 0, left: 0 },
      { input: await left.toBuffer(), top: pad, left: 16 },
      { input: await right.toBuffer(), top: pad, left: lw + gap + 16 },
    ])
    .png()
    .toFile(outPath);
}

async function capturePrint(page, outPdf, outHtml, shotDir) {
  const popupPromise = page.waitForEvent('popup', { timeout: 120000 }).catch(() => null);
  const fileBtn = page.locator('button', { hasText: /^File$/ }).first();
  await fileBtn.click();
  await page.waitForSelector('[role="menu"]', { timeout: 15000 });
  await page.locator('[role="menu"] [role="menuitem"]', { hasText: 'Generate PDF' }).click();
  const popup = await popupPromise;
  if (!popup) throw new Error('no print popup');
  await popup.waitForLoadState('domcontentloaded');
  await popup.waitForTimeout(1500);
  const html = await popup.content();
  writeFileSync(outHtml, html);
  const pdf = await popup.pdf({ format: 'Letter', printBackground: true });
  writeFileSync(outPdf, pdf);
  // Full print page shot + crops around Line one / Body line one
  await popup.screenshot({ path: path.join(shotDir, 'print-full.png'), fullPage: true });
  const cellPrint = popup.locator('text=Line one').first();
  const bodyPrint = popup.locator('text=Body line one').first();
  if (await cellPrint.count()) {
    await cellPrint.scrollIntoViewIfNeeded().catch(() => {});
    const box = await cellPrint.boundingBox();
    if (box) {
      await popup.screenshot({
        path: path.join(shotDir, 'print-cell-crop.png'),
        clip: {
          x: Math.max(0, box.x - 20),
          y: Math.max(0, box.y - 20),
          width: Math.min(600, box.width + 280),
          height: Math.min(220, box.height + 160),
        },
      });
    }
  }
  if (await bodyPrint.count()) {
    await bodyPrint.scrollIntoViewIfNeeded().catch(() => {});
    const box = await bodyPrint.boundingBox();
    if (box) {
      await popup.screenshot({
        path: path.join(shotDir, 'print-body-crop.png'),
        clip: {
          x: Math.max(0, box.x - 20),
          y: Math.max(0, box.y - 20),
          width: Math.min(700, box.width + 320),
          height: Math.min(220, box.height + 160),
        },
      });
    }
  }
  await popup.close().catch(() => {});
  const blankPara = (html.match(/class="om-blank"/g) || []).length;
  const blankLine = (html.match(/om-blank-line/g) || []).length;
  const blanks = (html.match(/om-blank/g) || []).length;
  return { blanks, blankPara, blankLine, bytes: pdf.length };
}

async function runSide(side, base) {
  const brand = brandFor(side);
  const sideDir = path.join(OUT, side);
  mkdirSync(sideDir, { recursive: true });
  await freeBaseKey('FB|9999997|OMM');
  await wipeDoc(brand.doc);

  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await login(page, base);
  await openNewWithTable(page, brand);
  await openBuilder(page, base, brand.doc);

  // Screenshot initial
  await page.screenshot({ path: path.join(sideDir, '01-builder-open.png'), fullPage: true });

  // Probe table title is an <input value>, not text content — wait for Cause start cell.
  await page.waitForFunction(
    () => Array.from(document.querySelectorAll('textarea')).some((a) => a.value === 'Cause start'),
    { timeout: 90000 }
  );

  const cellEl = await page.evaluateHandle(() => {
    const areas = Array.from(document.querySelectorAll('textarea'));
    return areas.find((a) => a.value === 'Cause start') || null;
  });
  const cell = cellEl.asElement();
  if (!cell) throw new Error('Cause start cell textarea not found — mediaMap.s1 table missing?');
  await cell.scrollIntoViewIfNeeded();
  await cell.click({ clickCount: 3 });
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(100);
  await page.keyboard.type('Line one', { delay: 20 });
  const snaps = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
    snaps.push(await cell.inputValue());
  }
  await page.keyboard.type('Line two', { delay: 20 });
  await page.waitForTimeout(400);
  // Blur so controlled value settles
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);
  const cellValue = await cell.inputValue();
  const cellProbe = {
    label: 'table-cell',
    value: cellValue,
    newlines: (cellValue.match(/\n/g) || []).length,
    hasTripleGap: /\n\n\n/.test(cellValue) || cellValue.split('\n').length >= 4,
    afterEachEnter: snaps,
  };
  log.steps.push({ cellProbe });
  await page.screenshot({ path: path.join(sideDir, '02-cell-after-enter.png'), fullPage: true });
  // Editor crop of the cell for side-by-side vs print
  try {
    const box = await cell.boundingBox();
    if (box) {
      await page.screenshot({
        path: path.join(sideDir, 'editor-cell-crop.png'),
        clip: {
          x: Math.max(0, box.x - 12),
          y: Math.max(0, box.y - 12),
          width: Math.min(520, box.width + 40),
          height: Math.min(200, box.height + 40),
        },
      });
    }
  } catch (err) {
    log.steps.push({ editorCellCropError: String(err?.message || err) });
  }

  // Body: RichTextArea under 1.0 Introduction (last contenteditable on blank books)
  let bodyProbe = { label: 'body', value: '', newlines: -1, hasTripleGap: false, afterEachEnter: [] };
  await page.getByText('1.0 Introduction', { exact: false }).first().scrollIntoViewIfNeeded().catch(() => {});
  const ceCount = await page.locator('[contenteditable=true]').count();
  const ce = page.locator('[contenteditable=true]').nth(Math.max(0, ceCount - 1));
  if (await ce.count()) {
    await ce.click();
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.type('Body line one', { delay: 20 });
    const bodySnaps = [];
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(80);
      // Count om-line divs (empty lines are empty divs; innerText collapses them)
      const meta = await ce.evaluate((node) => {
        const lines = node.querySelectorAll('[data-om-line]');
        return {
          lineCount: lines.length,
          texts: Array.from(lines).map((l) => l.textContent || ''),
          innerText: node.innerText,
        };
      });
      bodySnaps.push(meta);
    }
    await page.keyboard.type('Body line two', { delay: 20 });
    await page.waitForTimeout(300);
    const finalMeta = await ce.evaluate((node) => {
      const lines = node.querySelectorAll('[data-om-line]');
      return {
        lineCount: lines.length,
        texts: Array.from(lines).map((l) => l.textContent || ''),
        innerText: node.innerText,
      };
    });
    bodyProbe = {
      label: 'body',
      value: finalMeta.innerText,
      lineCount: finalMeta.lineCount,
      texts: finalMeta.texts,
      newlines: (finalMeta.innerText.match(/\n/g) || []).length,
      hasTripleGap: finalMeta.lineCount >= 5, // one + 3 empties + two
      afterEachEnter: bodySnaps,
    };
  }
  log.steps.push({ bodyProbe });
  await page.screenshot({ path: path.join(sideDir, '03-body-after-enter.png'), fullPage: true });
  try {
    if (await ce.count()) {
      const box = await ce.boundingBox();
      if (box) {
        await page.screenshot({
          path: path.join(sideDir, 'editor-body-crop.png'),
          clip: {
            x: Math.max(0, box.x - 12),
            y: Math.max(0, box.y - 12),
            width: Math.min(700, box.width + 40),
            height: Math.min(220, box.height + 40),
          },
        });
      }
    }
  } catch (err) {
    log.steps.push({ editorBodyCropError: String(err?.message || err) });
  }

  // Save Draft via Ctrl+S (AutoSave may also fire)
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyS');
  await page.keyboard.up('Control');
  await page.waitForTimeout(2500);
  const saveDraftBtn = page.getByRole('button', { name: /Save Draft/i }).first();
  if (await saveDraftBtn.count()) {
    const disabled = await saveDraftBtn.isDisabled().catch(() => true);
    if (!disabled) {
      await saveDraftBtn.click().catch(() => {});
      await page.waitForTimeout(2000);
    }
  }

  // Read back draft from server — cell + body content
  const afterSave = await page.evaluate(async (d) => {
    const r = await fetch('/api/drafts/' + encodeURIComponent(d));
    const j = await r.json().catch(() => ({}));
    const draft = j.draft || j;
    const media = (draft.mediaMap && draft.mediaMap.s1) || {};
    const tables = media.tables || [];
    const table = tables.find((t) => String(t.title || '').includes('Empty-lines')) || tables[0];
    const cell = table && table.rows && table.rows[0] ? table.rows[0][0] : null;
    const body = (draft.fields && draft.fields.s1) || null;
    return {
      cell,
      body,
      tableTitle: table && table.title,
      mediaKeys: Object.keys(draft.mediaMap || {}),
      cellNewlines: cell ? (String(cell).match(/\n/g) || []).length : -1,
      bodyLooksSpaced: typeof body === 'string' && /\n\n/.test(body),
    };
  }, brand.doc);
  log.steps.push({ afterSave });

  // Reload builder
  await openBuilder(page, base, brand.doc);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('textarea')).some((a) => /Line one|Cause start/.test(a.value)), { timeout: 90000 }).catch(() => {});
  await page.screenshot({ path: path.join(sideDir, '04-after-reload.png'), fullPage: true });

  const cellAfterReload = await page.evaluate(() => {
    const areas = Array.from(document.querySelectorAll('textarea'));
    const hit = areas.find((a) => /Line one|Cause start/.test(a.value));
    return hit ? hit.value : '';
  });
  const bodyAfterReload = await page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll('[contenteditable=true]'));
    const last = nodes[nodes.length - 1];
    if (!last) return { innerText: '', lineCount: 0, texts: [] };
    const lines = last.querySelectorAll('[data-om-line]');
    return {
      innerText: last.innerText,
      lineCount: lines.length,
      texts: Array.from(lines).map((l) => l.textContent || ''),
    };
  });

  let printInfo = { blanks: -1, bytes: 0 };
  try {
    printInfo = await capturePrint(
      page,
      path.join(sideDir, '05-print.pdf'),
      path.join(sideDir, '05-print.html'),
      sideDir
    );
    await page.screenshot({ path: path.join(sideDir, '06-after-print.png'), fullPage: true });
    // Editor vs print side-by-side for cell and body
    if (existsSync(path.join(sideDir, 'editor-cell-crop.png')) && existsSync(path.join(sideDir, 'print-cell-crop.png'))) {
      await sideBySide(
        path.join(sideDir, 'editor-cell-crop.png'),
        path.join(sideDir, 'print-cell-crop.png'),
        path.join(sideDir, 'side-by-side-cell.png'),
        'Editor cell',
        'Print cell'
      );
    }
    if (existsSync(path.join(sideDir, 'editor-body-crop.png')) && existsSync(path.join(sideDir, 'print-body-crop.png'))) {
      await sideBySide(
        path.join(sideDir, 'editor-body-crop.png'),
        path.join(sideDir, 'print-body-crop.png'),
        path.join(sideDir, 'side-by-side-body.png'),
        'Editor body',
        'Print body'
      );
    }
  } catch (err) {
    log.steps.push({ printError: String(err?.message || err) });
  }

  const result = {
    side,
    base,
    doc: brand.doc,
    cellProbe,
    bodyProbe,
    afterSave,
    cellAfterReload,
    bodyAfterReload,
    printInfo,
    cellKeepsGap: /\n\n\n/.test(cellAfterReload) || cellAfterReload.split('\n').length >= 4,
    bodyKeepsGap: (bodyAfterReload.lineCount || 0) >= 5 || (bodyAfterReload.innerText || '').split('\n').length >= 4,
  };
  log.sides[side] = result;
  writeFileSync(path.join(sideDir, 'result.json'), JSON.stringify(result, null, 2));
  await page.close();
  return result;
}

const sides = [];
if (SIDE === 'both' || SIDE === 'main') sides.push(['main', MAIN_BASE]);
if (SIDE === 'both' || SIDE === 'fix') sides.push(['fix', FIX_BASE]);

try {
  for (const [side, base] of sides) {
    console.log('RUN', side, base);
    await runSide(side, base);
  }
} finally {
  await browser.close();
  await prisma.$disconnect();
  writeFileSync(path.join(OUT, 'RESULTS.json'), JSON.stringify({ ...log, headFull: HEAD_FULL, headShort: HEAD_SHORT }, null, 2));
  const fix = log.sides.fix || {};
  const main = log.sides.main || {};
  const lines = [];
  lines.push('# Empty-lines evidence (Lev2 #172)');
  lines.push('');
  lines.push('Head (full): `' + HEAD_FULL + '`');
  lines.push('Head (short): `' + HEAD_SHORT + '`');
  lines.push('Zone: America/Chicago. Local DB only. 9999997 via POST /api/drafts/open-new.');
  lines.push('');
  lines.push('## What this head does');
  lines.push('- Cell serialize/parse keeps consecutive empty lines (GrowingCell Enter).');
  lines.push('- Print: `formatRichText({ keepBlankRuns: true })` only on table-cell paths in om-preview-media.');
  lines.push('- First empty = existing 4px om-blank; each additional = 1.2em om-blank-line (Designer).');
  lines.push('- Body + safety callouts stay on main collapse (one 4px spacer per blank run).');
  lines.push('- Text-PDF backup (om-pdf-write): om-blank → 4pt gap; om-blank-line → full LINE gap.');
  lines.push('');
  lines.push('## Fix side');
  lines.push('- Doc: `' + (fix.doc || '') + '`');
  lines.push('- Cell after reload: `' + JSON.stringify(fix.cellAfterReload || '') + '`');
  lines.push('- Body after reload lineCount: ' + String((fix.bodyAfterReload && fix.bodyAfterReload.lineCount) || '?'));
  lines.push('- Print info: `' + JSON.stringify(fix.printInfo || {}) + '`');
  if (main.doc) {
    lines.push('');
    lines.push('## Main side (optional)');
    lines.push('- Doc: `' + main.doc + '`');
    lines.push('- Print info: `' + JSON.stringify(main.printInfo || {}) + '`');
  }
  lines.push('');
  lines.push('## Shots (editor vs print side by side)');
  lines.push('- `fix/side-by-side-cell.png` — editor cell vs print cell');
  lines.push('- `fix/side-by-side-body.png` — editor body vs print body');
  lines.push('- Also: 01–06 sequence, 05-print.pdf/html, editor-*-crop.png, print-*-crop.png');
  lines.push('');
  lines.push('## Count note');
  lines.push('- Prior evidence "4 om-blank" = cell 2 + body probe 2 (SG: both had two empties; old head emitted 4px each).');
  lines.push('- At this head, body collapses → cell (1×4px + 1×1.2em) + body (1×4px collapsed).');
  lines.push('');
  lines.push('## Body opt-in (if VERT says yes)');
  lines.push('- One line: pass `{ keepBlankRuns: true }` from `bodyPara` in `src/lib/om-document-html.ts` (and optionally om-safety).');
  lines.push('');
  writeFileSync(path.join(OUT, 'MANIFEST.md'), lines.join('\n'));
  console.log('DONE', JSON.stringify({ out: OUT, head: HEAD_FULL, sides: Object.keys(log.sides), stamp }, null, 2));
}
