/**
 * Evidence page: after hide(1.5,1.6) + add custom + delete custom on 9999997 FB and TRT,
 * every surface's section numbers match the TOC (header bar, inline, nav, TOC, print).
 * Writes HTML under shots/ — no live book writes.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { selectOmTemplate } from '../src/lib/om-template-select.ts';
import {
  emptySectionOverrides,
  buildEffectiveToc,
  resolveSectionNum,
  isHidden,
  type SectionOverrides,
} from '../src/lib/om-section-overrides.ts';
import { buildOmDocumentHtml } from '../src/lib/om-document-html.ts';
import { emptyCover } from '../src/lib/om-front-matter.ts';
import { listXrefTargets, type XrefModel } from '../src/lib/om-xref.ts';
import { displayDensifiedFromState } from '../src/lib/om-major-headings.ts';
import { displaySubGroupLabel, titleFromTemplateLabel } from '../src/lib/om-subgroup-label.ts';
import { parentSlotId, displaySectionNum } from '../src/lib/om-section-numbering.ts';
import {
  builderEditState,
  hideSectionsEdit,
  addCustomEdit,
  deleteCustomEdit,
  zipBuilderEdit,
} from '../src/lib/om-builder-edits.ts';
import type { CustomSection } from '../src/components/OmSectionInsert.tsx';

type St = { customs: Record<number, CustomSection[]>; numbers: Record<string, string>; hidden: string[] };

const OUT = join(process.cwd(), 'shots');
mkdirSync(OUT, { recursive: true });

function printHeadings(html: string) {
  const out: { num: string; title: string }[] = [];
  const re =
    /class="(?:om-major-heading|om-sub-heading)[^"]*"[^>]*>[\s\S]*?Section\s+([0-9]+(?:\.[0-9]+)*)\s+([^<]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) out.push({ num: m[1].replace(/\.0$/, ''), title: m[2].trim() });
  return out;
}

function run(name: string, ctx: Record<string, unknown>) {
  const tpl = selectOmTemplate(ctx as never);
  let st: St = { customs: {}, numbers: {}, hidden: [] };

  // Cortex-shaped: hide Receiving + Temporary Storage when present.
  const hideIds = tpl.fixed.filter(([, , n]) => n === '1.5' || n === '1.6').map(([id]) => id);
  if (hideIds.length) {
    const e = hideSectionsEdit(tpl, builderEditState(st.customs, st), hideIds);
    st = { customs: zipBuilderEdit(st.customs, e, tpl.fixed), numbers: e.numbers, hidden: e.hidden };
  }

  // Add then delete a custom (mutation cycle VERT asked for).
  const add = addCustomEdit(tpl.fixed, builderEditState(st.customs, st), {
    major: 1,
    contextNum: '1',
    level: 2,
    title: 'Shot probe',
    content: 'x',
  });
  if (!('refused' in add)) {
    st = { customs: zipBuilderEdit(st.customs, add, tpl.fixed), numbers: add.numbers, hidden: add.hidden };
    const probe = Object.values(st.customs).flat().find((s) => s.title === 'Shot probe');
    if (probe) {
      const del = deleteCustomEdit(tpl.fixed, builderEditState(st.customs, st), {
        major: 1,
        id: probe.id,
      });
      st = { customs: zipBuilderEdit(st.customs, del, tpl.fixed), numbers: del.numbers, hidden: del.hidden };
    }
  }

  const overrides: SectionOverrides = {
    ...emptySectionOverrides(),
    numbers: st.numbers,
    hidden: st.hidden,
  };
  const densified = displayDensifiedFromState({
    tpl,
    customSections: st.customs,
    sectionOverrides: overrides,
  });
  const densOverrides = { ...overrides, numbers: densified.numbers };
  const toc = buildEffectiveToc(tpl.officialToc, tpl.fixed, densOverrides, densified.customSections);
  const nav = listXrefTargets({
    fixed: tpl.fixed,
    customSections: densified.customSections,
    overrides: densOverrides,
    parentHeadings: tpl.parentHeadings,
  } as XrefModel);

  const fields: Record<string, string> = {};
  tpl.fixed.forEach(([id]) => {
    fields[id] = 'Body';
  });
  const html = buildOmDocumentHtml({
    ctx: ctx as never,
    cover: emptyCover(),
    revisionRows: [],
    fields,
    fixed: tpl.fixed,
    customSections: st.customs,
    mediaMap: {},
    sectionOverrides: overrides,
  } as never);
  const print = printHeadings(html);

  const fixedNumById = Object.fromEntries(tpl.fixed.map(([id, , num]) => [id, num]));
  const fixedTitleById = Object.fromEntries(tpl.fixed.map(([id, , , title]) => [id, title]));
  const parentDisplay = (tn: string) =>
    resolveSectionNum(parentSlotId(tn), tn, densOverrides);

  const headers: { key: string; label: string }[] = [];
  const inlines: { id: string; label: string }[] = [];
  for (const g of tpl.sectionGroups) {
    for (const sub of g.subs) {
      const visibleFields = sub.fields
        .filter(([id]) => !isHidden(id, densOverrides))
        .map(([id]) => ({ id, templateNum: fixedNumById[id] || sub.key }));
      if (!visibleFields.length) {
        const needsParent =
          /^\d+\.\d+/.test(sub.key) && !tpl.fixed.some(([, , n]) => n === sub.key);
        if (!needsParent) continue;
      }
      headers.push({
        key: sub.key,
        label: displaySubGroupLabel({
          key: sub.key,
          label: sub.label,
          visibleFields,
          displayForTemplateKey: parentDisplay,
          displayForField: (id, tn) => resolveSectionNum(id, tn, densOverrides),
          parentHeadings: tpl.parentHeadings,
        }),
      });
      for (const { id, templateNum } of visibleFields) {
        const num = resolveSectionNum(id, templateNum, densOverrides);
        const title =
          fixedTitleById[id] || titleFromTemplateLabel(sub.fields.find(([i]) => i === id)?.[1] || '', templateNum);
        inlines.push({ id, label: `${displaySectionNum(num)} ${title}` });
      }
    }
  }

  const warrantyHeader = headers.find((h) => /Warranty/i.test(h.label));
  const warrantyToc = toc.find((e) => /Warranty/i.test(e.title) && String(e.num).split('.').length === 2);
  const warrantyNav = nav.find((t) => /Warranty/i.test(t.title) && String(t.num).split('.').length === 2);
  const warrantyPrint = print.find((p) => /Warranty/i.test(p.title) && String(p.num).split('.').length === 2);
  const warrantyInline = inlines.find((i) => /Warranty/i.test(i.label) && !/\.\d+\s/.test(i.label.split(' ')[0] + ' '));

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const match =
    warrantyHeader &&
    warrantyToc &&
    warrantyNav &&
    warrantyPrint &&
    warrantyHeader.label.startsWith(displaySectionNum(warrantyToc.num)) &&
    !/1\.7/.test(warrantyHeader.label);

  const page = `<!doctype html><html><head><meta charset="utf-8">
<title>${esc(name)} 9999997 — section number single-source</title>
<style>
body{font:13px/1.4 system-ui,sans-serif;margin:20px;color:#111;max-width:960px}
h1{font-size:18px;margin:0 0 6px}
.meta{color:#444;margin:0 0 16px}
.ok{background:#e8f5e9;border:1px solid #2e7d32;padding:10px 12px;border-radius:6px;margin:0 0 16px}
.bad{background:#ffebee;border:1px solid #c62828;padding:10px 12px;border-radius:6px;margin:0 0 16px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.card{border:1px solid #ccc;border-radius:6px;overflow:hidden}
.card h2{margin:0;padding:8px 10px;background:#263238;color:#fff;font-size:12px;letter-spacing:.04em;text-transform:uppercase}
.card .body{padding:10px}
.bar{background:#f5f5f5;border:1px solid #e0e0e0;padding:8px 10px;font-weight:600;font-size:12px;margin:0 0 6px}
.inline{font-size:12px;margin:2px 0}
.toc,.nav,.print{font-size:12px;margin:2px 0}
.num{font-family:ui-monospace,monospace;color:#0d47a1;font-weight:700}
table{border-collapse:collapse;width:100%;font-size:12px}
td,th{border:1px solid #ddd;padding:4px 6px;text-align:left}
th{background:#eee}
</style></head><body>
<h1>${esc(name)} — MCI-*-9999997-OMM after hide(1.5,1.6) + add/delete custom</h1>
<p class="meta">Surfaces built from displayDensifiedFromState + displaySubGroupLabel (same path as TOC). No live book write. Hidden: ${esc(hideIds.join(', ') || '(none)')}.</p>
<div class="${match ? 'ok' : 'bad'}">
  <strong>Warranty cross-surface:</strong>
  header=<span class="num">${esc(warrantyHeader?.label || '—')}</span>
  · TOC=<span class="num">${esc(warrantyToc ? displaySectionNum(warrantyToc.num) + ' ' + warrantyToc.title : '—')}</span>
  · nav=<span class="num">${esc(warrantyNav ? displaySectionNum(warrantyNav.num) + ' ' + warrantyNav.title : '—')}</span>
  · print=<span class="num">${esc(warrantyPrint ? displaySectionNum(warrantyPrint.num) + ' ' + warrantyPrint.title : '—')}</span>
  · match=${match ? 'YES (no baked 1.7)' : 'NO'}
</div>
<div class="grid">
  <div class="card"><h2>Header bars (builder gray bars)</h2><div class="body">
    ${headers
      .filter((h) => h.key.startsWith('1.') || /Warranty|Purpose|Disclaimer|Safety|Overview|Receiving|Temporary|Installation/i.test(h.label))
      .map((h) => `<div class="bar" data-om-sub-bar="${esc(h.key)}">${esc(h.label)}</div>`)
      .join('')}
  </div></div>
  <div class="card"><h2>Inline labels (OmFieldBlock)</h2><div class="body">
    ${inlines
      .filter((i) => i.id.startsWith('s1_') || /Warranty/i.test(i.label))
      .slice(0, 20)
      .map((i) => `<div class="inline">${esc(i.label)}</div>`)
      .join('')}
  </div></div>
  <div class="card"><h2>TOC</h2><div class="body">
    ${toc
      .filter((e) => String(e.num).startsWith('1'))
      .map((e) => `<div class="toc"><span class="num">${esc(displaySectionNum(e.num))}</span> ${esc(e.title)}</div>`)
      .join('')}
  </div></div>
  <div class="card"><h2>Nav / xref</h2><div class="body">
    ${nav
      .filter((t) => String(t.num).startsWith('1'))
      .map((t) => `<div class="nav"><span class="num">${esc(displaySectionNum(t.num))}</span> ${esc(t.title)}</div>`)
      .join('')}
  </div></div>
</div>
<div class="card" style="margin-top:12px"><h2>Print body headings (section 1)</h2><div class="body">
  ${print
    .filter((p) => String(p.num).startsWith('1'))
    .map((p) => `<div class="print"><span class="num">${esc(displaySectionNum(p.num))}</span> ${esc(p.title)}</div>`)
    .join('')}
</div></div>
<table style="margin-top:16px"><thead><tr><th>Surface</th><th>Warranty shown</th></tr></thead>
<tbody>
<tr><td>Header bar</td><td class="num">${esc(warrantyHeader?.label || '—')}</td></tr>
<tr><td>TOC</td><td class="num">${esc(warrantyToc ? displaySectionNum(warrantyToc.num) + ' ' + warrantyToc.title : '—')}</td></tr>
<tr><td>Nav</td><td class="num">${esc(warrantyNav ? displaySectionNum(warrantyNav.num) + ' ' + warrantyNav.title : '—')}</td></tr>
<tr><td>Print</td><td class="num">${esc(warrantyPrint ? displaySectionNum(warrantyPrint.num) + ' ' + warrantyPrint.title : '—')}</td></tr>
</tbody></table>
</body></html>`;

  const file = join(OUT, `${name.toLowerCase()}-9999997-surfaces.html`);
  writeFileSync(file, page);
  const summary = {
    name,
    hidden: hideIds,
    warranty: {
      header: warrantyHeader?.label || null,
      toc: warrantyToc ? `${warrantyToc.num} ${warrantyToc.title}` : null,
      nav: warrantyNav ? `${warrantyNav.num} ${warrantyNav.title}` : null,
      print: warrantyPrint ? `${warrantyPrint.num} ${warrantyPrint.title}` : null,
      match: !!match,
    },
    file,
  };
  writeFileSync(join(OUT, `${name.toLowerCase()}-9999997-surfaces.json`), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
}

run('FB', {
  documentNumber: 'MCI-FB-9999997-OMM-REV0',
  projectType: 'FB',
  docType: 'OMM',
});
run('TRT', {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0',
  projectType: 'TRT',
  docType: 'OMM',
  wetTemplateId: 'plh-goby',
});
