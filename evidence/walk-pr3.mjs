/**
 * PR3 evidence: one-file publish on local 9999997 FB book.
 * Never opens Cortex/FB-CTX/protected books. No prod writes outside BASE.
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('/workspace/lev2-prod-evidence/0526287/walk/node_modules/playwright-core');

const B = process.env.BASE_URL || 'http://127.0.0.1:3591';
const ROOT = '/workspace/lev2-inline-pr3';
const ASSETS = path.join(ROOT, 'evidence/_assets');
const OUT = path.join(ROOT, 'evidence', process.env.EVIDENCE_SHA || 'pending');
const EMAIL = 'ship-e2e-local@motorcontrols.com';
const PW = fs.readFileSync('/workspace/lev2-landscape-l3/.e2e-pw', 'utf8').trim();
if (/^(jhuckabee|jfaa)@/i.test(EMAIL)) throw new Error('owner refused');

const PROT =
  /cnztfb3wvftg6ete7ccg|qk7kvd2dgu985n9g9te1|9jrxuhyeqzem1t27rvt7|n6ryjolkg9p494wnpzgn|iii91afa1eicd3ur1hbb|2vdxj3qspqwlnh8dmgpe|cmvfpdjaf0001ia08z8yh8xh3|cmvgz1fib0000l608bz18teh5|cmvfpd9ei0000ia08jkflr9df|cmvpljp490000l108t5u8ola2|cmvsuuiob0000l108yvcubekc|cmvsuuipk0001l108vkf2eb44|0000562|SANDALS|WET.?master|Masters|UNNUMBERED-2vdxj3qspqwlnh8dmgpe|FLORIS/i;
const CORTEX_DOC = /FB-CTX-OMM-REV|FLOBOY-CORTEX-OMM-REV|FloBoy-Cortex-OMM-REV/i;

const TAG = 'P3' + Date.now().toString(36).toUpperCase().slice(-6);
const D = '\u2013';
fs.mkdirSync(OUT, { recursive: true });

const R = {
  startedAt: new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour12: true }) + ' CT',
  base: B, tag: TAG, checks: [], created: { drafts: [], register: [] },
  blocked: [], alerts: [], notes: [], export: {}, failLoud: {},
};
const log = (s) => {
  const l = `[${new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour12: true })} CT] ${s}`;
  console.log(l);
  fs.appendFileSync(path.join(OUT, 'walk.log'), l + '\n');
};
const chk = (n, p, d = '') => {
  R.checks.push({ n, p: !!p, d: String(d).slice(0, 4000) });
  log(`${p ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + String(d).slice(0, 400) : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nextPn = () => ('9999997' + TAG.replace(/[^A-Z0-9]/gi, '').slice(-6) + '1').slice(0, 16);

function pdfAtt(id, fileName, pageCount) {
  const bytes = fs.readFileSync(path.join(ASSETS, fileName));
  return {
    id, fileName, pageCount, byteSize: bytes.length,
    dataUrl: 'data:application/pdf;base64,' + bytes.toString('base64'),
  };
}

function indexTable(id, rows, rowPdfIds) {
  return {
    id, title: '', headers: ['Attachment / Document', 'Page'], colWidths: [88, 12],
    variant: 'toc', rows, rowPdfIds, rowKinds: rows.map(() => 'data'),
  };
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const bctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  await bctx.route('**/*', (route) => {
    const req = route.request();
    const u = req.url();
    if (PROT.test(u) || CORTEX_DOC.test(u)) {
      R.blocked.push({ url: u.slice(0, 200), method: req.method() });
      return route.abort();
    }
    if (!u.startsWith(B) && !['GET', 'HEAD', 'OPTIONS'].includes(req.method())) {
      R.blocked.push({ url: u.slice(0, 200), method: req.method(), reason: 'non-local-write' });
      return route.abort();
    }
    return route.continue();
  });

  const onDialog = async (d) => {
    const msg = d.message();
    R.alerts.push({ type: d.type(), msg: msg.slice(0, 1500) });
    log('dialog ' + d.type() + ': ' + msg.slice(0, 300));
    try { await d.accept(); } catch { /* already handled */ }
  };
  // Popup print windows fire dialogs on their own Page — listen at context level only.
  bctx.on('page', (p) => { p.on('dialog', onDialog); });
  const page = await bctx.newPage();

  // Login
  const csrfRes = await page.request.get(B + '/api/auth/csrf');
  const { csrfToken } = await csrfRes.json();
  const loginRes = await page.request.post(B + '/api/auth/callback/credentials', {
    form: { csrfToken, email: EMAIL, password: PW, callbackUrl: B + '/dashboard', json: 'true' },
  });
  chk('login', loginRes.ok() || loginRes.status() === 200, String(loginRes.status()));
  await page.goto(B + '/dashboard', { waitUntil: 'domcontentloaded', timeout: 120000 });

  const a = pdfAtt('pdf_a', 'MCI-VFD-Cutsheet-A.pdf', 2);
  const b = pdfAtt('pdf_b', 'MCI-FLOBOY-Brochure-B.pdf', 1);
  const c = pdfAtt('pdf_c', 'MCI-Pump-Datasheet.pdf', 1);

  const projNo = nextPn();
  const client = `E2E${TAG}`.slice(0, 20);
  const desc = `PR3INLINE`;
  const doc = `MCI${D}FB-${projNo}${D}${client}${D}${desc}${D}OMM${D}REV0.1`;
  if (PROT.test(doc) || CORTEX_DOC.test(doc)) throw new Error('PROT/Cortex doc refused');

  const mediaMap = {
    s8: {
      images: [], tables: [indexTable('idx_s8', [
        ['MCI – VFD – Cutsheet-A', 'X'],
        ['MCI – FLOBOY – Brochure-B', 'X'],
      ], ['pdf_a', 'pdf_b'])],
      alerts: [], pdfs: [a, b], hmiPlates: [],
    },
    s9: {
      images: [], tables: [indexTable('idx_s9', [
        ['MCI – Pump – Datasheet', 'X'],
      ], ['pdf_c'])],
      alerts: [], pdfs: [c], hmiPlates: [],
    },
  };

  const openBody = {
    documentNumber: doc,
    ctx: {
      documentNumber: doc, num: doc, projectNumber: projNo, client, description: desc,
      docType: 'OMM', docTypeName: 'O&M Manual', revision: '0.1', revisionLabel: 'REV0.1',
      blankDocument: false, projectType: 'FB',
    },
    fields: {}, customSections: {}, mediaMap,
    cover: {
      projectTitle: `PR3 inline publish ${TAG}`,
      systemSpecs: '9999997 PR3 local',
      logoWidthPercent: 48, systemImageWidthPercent: 70,
    },
    revisionRows: [{
      issue: 'IFR', revision: '0.1', date: '11.04.2026', revisedSections: 'ALL',
      description: 'Initial - PR3 one-file publish evidence',
    }],
    sectionOverrides: { titles: {}, hidden: [], numbers: {}, pages: {} },
    status: 'draft', savedAt: new Date().toISOString(),
  };

  const openRes = await page.evaluate(async (bd) => {
    const res = await fetch('/api/drafts/open-new', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd),
    });
    const text = await res.text();
    let j = null; try { j = JSON.parse(text); } catch {}
    return { status: res.status, text: text.slice(0, 800), j };
  }, openBody);
  const openOk = openRes.status === 200 || openRes.status === 201;
  chk('open-new FB templateBookPayload', openOk, `${openRes.status} ${doc}`);
  if (!openOk) {
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(R, null, 2));
    await browser.close(); process.exit(1);
  }
  const key = openRes.j?.documentNumber || openRes.j?.draft?.documentNumber || doc;
  R.created.drafts.push(key);
  log('opened ' + key);

  // Open builder
  await page.goto(B + '/om-builder?doc=' + encodeURIComponent(key), { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('text=Generate PDF', { timeout: 120000 }).catch(() => {});
  await sleep(2500);
  await page.screenshot({ path: path.join(OUT, '01-builder.png'), fullPage: false });

  // Generate PDF — expect one published download, no SECTION-PACKS
  const beforeAlerts = R.alerts.length;
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 180000 }).catch((e) => ({ error: String(e) })),
    page.getByRole('button', { name: 'Generate PDF' }).click({ timeout: 30000 }).catch(async () => {
      // File menu path
      const fileBtn = page.getByRole('button', { name: /^File$/i }).first();
      if (await fileBtn.count()) {
        await fileBtn.click();
        await page.getByText('Generate PDF', { exact: true }).click();
      } else {
        await page.evaluate(() => {
          const btns = [...document.querySelectorAll('button')];
          const b = btns.find((x) => /Generate PDF/i.test(x.textContent || ''));
          if (b) b.click();
        });
      }
    }),
  ]);

  let publishedPath = null;
  if (download && !download.error) {
    const suggested = download.suggestedFilename();
    publishedPath = path.join(OUT, suggested || 'published.pdf');
    await download.saveAs(publishedPath);
    R.export.filename = suggested;
    R.export.bytes = fs.statSync(publishedPath).size;
    chk('published download', true, `${suggested} ${R.export.bytes}b`);
    chk('not SECTION-PACKS filename', !/SECTION-PACKS/i.test(suggested || ''), suggested);
  } else {
    chk('published download', false, download?.error || 'no download');
  }

  await sleep(1500);
  const newAlerts = R.alerts.slice(beforeAlerts);
  const alertText = newAlerts.map((a) => a.msg).join('\n---\n');
  fs.writeFileSync(path.join(OUT, '02-publish-alert.txt'), alertText || '(no alert)');
  chk('alert has no SECTION-PACKS', !/SECTION-PACKS/i.test(alertText), alertText.slice(0, 300));
  chk('alert has no two-file / not-inside copy', !/not inside|both files|Keep both|separate .*PACKS/i.test(alertText), alertText.slice(0, 300));
  chk('alert mentions published PDF', /Published PDF downloaded/i.test(alertText), alertText.slice(0, 300));

  // Render PDF pages
  if (publishedPath && fs.existsSync(publishedPath)) {
    try {
      execFileSync('pdftoppm', ['-png', '-r', '110', publishedPath, path.join(OUT, 'pub')], { timeout: 60000 });
      const pages = fs.readdirSync(OUT).filter((f) => /^pub-\d+\.png$/.test(f)).sort();
      R.export.pageImages = pages;
      chk('pdftoppm pages', pages.length > 0, String(pages.length));
      // Heuristic picks: TOC often early, Index near attach sections, attachment pages have our labels
      // Copy first few + last few for MANIFEST
      pages.slice(0, 3).forEach((f, i) => fs.copyFileSync(path.join(OUT, f), path.join(OUT, `shot-early-${i + 1}.png`)));
      if (pages.length > 3) {
        pages.slice(-3).forEach((f, i) => fs.copyFileSync(path.join(OUT, f), path.join(OUT, `shot-late-${i + 1}.png`)));
      }
      // Text extract for page numbers / labels
      const txt = execFileSync('pdftotext', ['-layout', publishedPath, '-'], { encoding: 'utf8', timeout: 30000 });
      fs.writeFileSync(path.join(OUT, '03-published.txt'), txt.slice(0, 50000));
      chk('published contains VFD cutsheet label', /VFD|Cutsheet-A/i.test(txt), 'label scan');
      chk('published page count >= body+3 packs', pages.length >= 4, String(pages.length));
      // Index cells should be stamped (not left as X for attached rows)
      const idxX = (txt.match(/CUTSHEET-A[^\n]*\n?[^\n]*X\b/i) || txt.match(/CUTSHEET-A\s+X\b/i));
      chk('Index stamped (no bare X on cutsheet row)', !idxX, idxX ? idxX[0] : 'stamped or absent');
      chk('Index shows numeric page for cutsheet', /CUTSHEET-A[^\n]*\d{1,3}|CUTSHEET-A\s+\d{1,3}/i.test(txt) || /Cutsheet-A[^\n]{0,40}\d{1,3}/i.test(txt), 'scan');
    } catch (e) {
      chk('pdftoppm', false, String(e).slice(0, 300));
    }
  }

  // Fail-loud: second book with missing attachment
  const projNo2 = nextPn().replace(/1$/, '2');
  const doc2 = `MCI${D}FB-${projNo2}${D}${client}${D}PR3FAIL${D}OMM${D}REV0.1`;
  const mediaMissing = {
    s8: {
      images: [], tables: [], alerts: [],
      pdfs: [{ id: 'gone', fileName: 'Missing-Cutsheet.pdf', dataUrl: '', byteSize: 0, pageCount: 1 }],
      hmiPlates: [],
    },
  };
  const open2 = {
    ...openBody,
    documentNumber: doc2,
    ctx: { ...openBody.ctx, documentNumber: doc2, num: doc2, projectNumber: projNo2, description: 'PR3FAIL' },
    mediaMap: mediaMissing,
    cover: { ...openBody.cover, projectTitle: `PR3 fail-loud ${TAG}` },
  };
  const openRes2 = await page.evaluate(async (bd) => {
    const res = await fetch('/api/drafts/open-new', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd),
    });
    const text = await res.text();
    let j = null; try { j = JSON.parse(text); } catch {}
    return { status: res.status, j, text: text.slice(0, 400) };
  }, open2);
  chk('open-new fail-loud book', openRes2.status === 200 || openRes2.status === 201, String(openRes2.status));
  const key2 = openRes2.j?.documentNumber || openRes2.j?.draft?.documentNumber || doc2;
  R.created.drafts.push(key2);

  await page.goto(B + '/om-builder?doc=' + encodeURIComponent(key2), { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('text=Generate PDF', { timeout: 120000 }).catch(() => {});
  // Wait until the missing attachment is in the builder (draft has it; React must hydrate).
  await page.waitForFunction(() => /Missing-Cutsheet|re-attach required/i.test(document.body.innerText || ''), { timeout: 90000 }).catch(() => {});
  await sleep(1500);
  await page.evaluate(() => {
    window.__pr3Alerts = [];
    const orig = window.alert.bind(window);
    window.alert = (m) => {
      try { window.__pr3Alerts.push(String(m)); } catch {}
      return orig(m);
    };
  });
  const beforeFail = R.alerts.length;
  let failDownload = false;
  page.once('download', () => { failDownload = true; });
  {
    const fileBtn = page.getByRole('button', { name: /^File$/i }).first();
    if (await fileBtn.count()) {
      await fileBtn.click();
      await sleep(400);
      await page.getByText('Generate PDF', { exact: true }).first().click({ timeout: 15000 });
    } else {
      await page.evaluate(() => {
        const nodes = [...document.querySelectorAll('button, [role="menuitem"]')];
        const b = nodes.find((x) => /^Generate PDF$/i.test((x.textContent || '').trim()));
        if (b) b.click();
      });
    }
  }
  await sleep(6000);
  const hooked = await page.evaluate(() => (window.__pr3Alerts || []).join('\n')).catch(() => '');
  const failAlerts = (R.alerts.slice(beforeFail).map((a) => a.msg).join('\n') + '\n' + hooked).trim();
  fs.writeFileSync(path.join(OUT, '04-fail-loud-alert.txt'), failAlerts || '(no alert)');
  await page.screenshot({ path: path.join(OUT, '04-fail-loud.png'), fullPage: false }).catch(() => {});
  R.failLoud = { alerts: failAlerts.slice(0, 1500), downloaded: failDownload };
  chk('fail-loud alert', /Publish stopped|Missing-Cutsheet|re-attach/i.test(failAlerts), failAlerts.slice(0, 400));
  chk('fail-loud no download', !failDownload, String(failDownload));
  chk('fail-loud no SECTION-PACKS', !/SECTION-PACKS/i.test(failAlerts), failAlerts.slice(0, 200));

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(R, null, 2));
  log('done');
  await browser.close();
  const failed = R.checks.filter((c) => !c.p);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ ...R, crash: String(e) }, null, 2));
  process.exit(1);
});
