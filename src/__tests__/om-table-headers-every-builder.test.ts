// @vitest-environment jsdom
// Every builder prints and edits table headers the same way: each header cell of every table its
// templates seed (and the revision page's tables) is bold and centered, in each builder's colours,
// whatever header alignment or weight the stored table carries.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SectionTable } from '@/lib/om-media';
import { defaultTable } from '@/lib/om-media';
import { renderPageTableHtml, renderSectionTableHtml, renderStandaloneTableHtml } from '@/lib/om-preview-media';
import { brandTableBlue } from '@/lib/brand-logos';
import { createAllFtxStandardTables } from '@/lib/om-presets/ftx-standard-tables';
import { createAllHousingTables } from '@/lib/om-presets/ftx-housing-tables';
import { createOverviewSpecsTable } from '@/lib/om-presets/ftx-overview-table';
import { createHousingOverviewTable } from '@/lib/om-presets/ftx-housing-overview';
import { createWetPreventiveMaintenanceTable } from '@/lib/om-presets/wet-pm-table';
import {
  createPcnApprovalTable,
  createPcnChangeTypeTable,
  createPcnDistributionTable,
  createPcnProductsTable,
  createPcnRevisionTable,
} from '@/lib/om-presets/pcn-tables';
import roTemplate from '@/lib/om-presets/wet-ro-template.json';
import { defaultRevisionRows, issueLegendTable, revisionHistoryTable } from '@/lib/om-front-matter';
import { SectionMediaControls } from '@/components/SectionMediaControls';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const withId = (t: Omit<SectionTable, 'id'> | SectionTable, id: string): SectionTable => ({ id, ...t }) as SectionTable;
const roTables = Object.values((roTemplate as { mediaMap: Record<string, { tables?: SectionTable[] }> }).mediaMap)
  .flatMap((m) => m.tables || [])
  .filter((t) => t.variant !== 'toc');
const revision = revisionHistoryTable(defaultRevisionRows({ revision: '0', revisionLabel: 'REV0' }));
const legend = issueLegendTable(null)!;

/** Each builder (by its project type) and the tables its templates seed. */
const BUILDERS: Record<string, { projectType: string; tables: SectionTable[] }> = {
  'PS (Flowtronex)': {
    projectType: 'PS',
    tables: [
      ...Object.values(createAllFtxStandardTables()).flat(),
      ...Object.values(createAllHousingTables()).flat(),
      createOverviewSpecsTable(),
      createHousingOverviewTable(),
    ],
  },
  'TRT (WET)': { projectType: 'TRT', tables: [createWetPreventiveMaintenanceTable()] },
  'TRT (RO template)': { projectType: 'TRT', tables: roTables },
  'CP (MCI)': { projectType: 'CP', tables: [withId(defaultTable(), 'cp-default')] },
  'FB (FloBoy)': { projectType: 'FB', tables: [withId(defaultTable(), 'fb-default')] },
  'PCN / other': {
    projectType: 'MCI',
    tables: [createPcnRevisionTable(), createPcnApprovalTable(), createPcnChangeTypeTable(), createPcnProductsTable(), createPcnDistributionTable()],
  },
};

/** The same table as an existing book may have stored it: left/right header alignment, header and title rows. */
function storedFormatting(t: SectionTable): SectionTable {
  const rows = [['Group A', ...Array(Math.max(0, t.headers.length - 1)).fill('')], ['Header row', ...Array(Math.max(0, t.headers.length - 1)).fill('')], ...t.rows];
  return {
    ...t,
    id: `${t.id}-stored`,
    variant: 'grid',
    rows,
    rowKinds: ['title', 'header', ...t.rows.map(() => 'data' as const)],
    titleAlign: 'left',
    headers: t.headers.map((h) => `**${h}**`),
  } as SectionTable;
}

function headerCells(html: string): HTMLElement[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  return [...doc.querySelectorAll<HTMLElement>('th, td.om-tbl-title')];
}

describe('table headers are bold and centered in every builder', () => {
  for (const [name, { projectType, tables }] of Object.entries(BUILDERS)) {
    it(`${name}: ${tables.length} template tables and their stored-format copies print bold and centered`, () => {
      expect(tables.length).toBeGreaterThan(0);
      const blue = brandTableBlue(projectType);
      let checked = 0;
      for (const t of [...tables, ...tables.map(storedFormatting)]) {
        for (const html of [
          renderStandaloneTableHtml(t, projectType),
          renderSectionTableHtml(t, blue, 'Table 1-1'),
          renderPageTableHtml(t, blue),
        ]) {
          for (const cell of headerCells(html)) {
            expect(cell.style.fontWeight, `${t.id} ${cell.textContent}`).toBe('700');
            expect(cell.style.textAlign, `${t.id} ${cell.textContent}`).toBe('center');
            checked++;
          }
        }
      }
      expect(checked).toBeGreaterThan(0);
    });
  }

  it('the revision page tables (Revision History, Issue Legend) print bold and centered headers', () => {
    for (const projectType of ['PS', 'TRT', 'CP', 'FB', 'MCI']) {
      for (const t of [revision, legend]) {
        const cells = headerCells(renderPageTableHtml(t, brandTableBlue(projectType)));
        expect(cells.length).toBeGreaterThan(0);
        cells.forEach((c) => {
          expect(c.style.fontWeight).toBe('700');
          expect(c.style.textAlign).toBe('center');
        });
      }
    }
  });
});

describe('the editor shows the same headers in every builder', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  for (const [name, { projectType, tables }] of Object.entries(BUILDERS)) {
    it(`${name}: header inputs are bold and centered and header cells carry no controls`, async () => {
      const t = storedFormatting(tables[0]);
      await act(async () =>
        root.render(
          createElement(SectionMediaControls, {
            media: { images: [], tables: [t], alerts: [] },
            onChange: () => {},
            headerBlue: brandTableBlue(projectType),
          })
        )
      );
      const table = host.querySelector('table')!;
      const ths = [...table.querySelectorAll('th')];
      expect(ths.length).toBe(t.headers.length + 1);
      ths.forEach((th) => {
        // An editable header cell styles itself with classes; a locked table shows its print cells.
        const bold = th.className.includes('font-bold') || th.style.fontWeight === '700';
        const centered = th.className.includes('text-center') || th.style.textAlign === 'center';
        expect(bold && centered, th.outerHTML.slice(0, 200)).toBe(true);
        expect(th.querySelector('button, [role="button"], select')).toBeNull();
      });
      const inputs = [...table.querySelectorAll('thead input, tbody td[colspan] > input')] as HTMLInputElement[];
      [...table.querySelectorAll<HTMLElement>('td.om-tbl-title')].forEach((td) => {
        expect(td.style.fontWeight).toBe('700');
        expect(td.style.textAlign).toBe('center');
      });
      inputs.forEach((i) => {
        expect(i.className).toContain('font-bold');
        expect(i.className).toContain('text-center');
        expect(i.className).not.toMatch(/text-(left|right)\b/);
      });
      expect(table.textContent).not.toMatch(/[▲▼⇅]/);
    });
  }
});
