/**
 * Tall table row with an in-cell bare alert.
 *
 * Bare alerts must not match the KEEP_TOGETHER selector used by om-pdf-export
 * (same selector as releaseOversizedRows / print keep-together). Section alerts
 * stay keep-together; bare in-cell alerts may split across a page break with the row.
 *
 * Uses Element.matches under jsdom — same selector semantics Chrome applies.
 */
/** @vitest-environment jsdom */
import { describe, expect, it } from 'vitest';
import type { SectionTable } from '@/lib/om-media';
import { renderSectionTableHtml } from '@/lib/om-preview-media';

/** Must stay in sync with KEEP_TOGETHER_SELECTOR in om-pdf-export.ts */
const KEEP_TOGETHER_SELECTOR =
  '.om-safety-alert:not(.om-safety-alert--bare), .om-safety-legend, .hmi-plate, .hmi-note-with-image';

const BLUE = '#17B0E6';

function tallAlertTable(): SectionTable {
  const alert =
    '{alert:WARNING}Risk of injury from rotating fan blades. Remove all power to the fans before opening the fan grill.{/alert}';
  const lines = Array.from({ length: 80 }, (_, i) => `${i + 1}. Maintenance step line for Filter Fans.`);
  return {
    id: 'tbl_cell_alert_break',
    title: 'Table 5-1 - Filter Fans',
    headers: ['Procedure'],
    rows: [[`Filter Fans\n${alert}\n${lines.join('\n')}`]],
    rowKinds: ['data'],
    colWidths: [100],
  } as SectionTable;
}

describe('in-cell alert tall row (keep-together)', () => {
  it('bare alert is present, page-break-inside auto, and is not a keep-together target', () => {
    const tableHtml = renderSectionTableHtml(tallAlertTable(), BLUE);
    expect(tableHtml).toContain('om-safety-alert--bare');
    expect(tableHtml).toMatch(/page-break-inside:\s*auto\s*!important/);
    expect(tableHtml).toMatch(/break-inside:\s*auto\s*!important/);

    document.body.innerHTML = tableHtml;
    const bare = document.querySelector('.om-safety-alert--bare');
    expect(bare).toBeTruthy();
    expect(bare!.matches(KEEP_TOGETHER_SELECTOR)).toBe(false);

    const boxed = document.createElement('div');
    boxed.className = 'om-safety-alert';
    expect(boxed.matches(KEEP_TOGETHER_SELECTOR)).toBe(true);

    expect(document.querySelectorAll('table.om-grid tbody tr').length).toBeGreaterThanOrEqual(1);
  });
});
