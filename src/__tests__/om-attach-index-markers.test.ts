import { describe, it, expect } from 'vitest';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import type { SectionTable } from '@/lib/om-media';

// Attachment Index (toc variant) prints plain text: style markers saved by the
// cell toolbar must never show as literal {b}..{/b} text in preview or print.
const MARKER = /\{\/?(b|i|u|sub|sup|size[^}]*|color[^}]*)\}/;

const tocTable = {
  id: 'attach-index-markers',
  title: '{b}Attachments{/b}',
  headers: ['Attachment', 'Page'],
  colWidths: [80, 20],
  variant: 'toc',
  rows: [
    ['{b}PANEL UL AUTHORIZATION{/b}', '{b}864{/b}'],
    ['{i}{u}PLC AB 5069, HMI{/u}{/i}', '12'],
    ['{color:#003087}Cooling{/color} H{sub}2{/sub}O {size:14}Loop{/size}', ''],
  ],
} as SectionTable;

describe('attachment index: rich markers print as plain text', () => {
  it('drops markers from the title, attachment names and page cells', () => {
    const html = renderSectionTableHtml(tocTable, '#1565A3');
    expect(html).not.toMatch(MARKER);
    expect(html).toContain('>Attachments</p>');
    expect(html).toContain('>PANEL UL AUTHORIZATION</span>');
    expect(html).toContain('>864</span>');
    expect(html).toContain('>PLC AB 5069, HMI</span>');
    expect(html).toContain('>Cooling H2O Loop</span>');
  });

  it('leaves plain attachment text unchanged', () => {
    const plain = {
      ...tocTable,
      title: 'Attachments',
      rows: [['PANEL UL AUTHORIZATION', '864'], ['PLC AB 5069, HMI', '12']],
    } as SectionTable;
    const html = renderSectionTableHtml(plain, '#1565A3');
    expect(html).toContain('>Attachments</p>');
    expect(html).toContain('>PANEL UL AUTHORIZATION</span>');
    expect(html).toContain('>864</span>');
    expect(html).toContain('>PLC AB 5069, HMI</span>');
  });
});
