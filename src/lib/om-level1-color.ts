/** Level 1 titles + TOC majors use division blue. Strong tags were winning and printing black. */

export function paintLevel1BrandBlue(doc: Document, blue: string): void {
  const color = blue || '#17B0E6';
  const nodes = doc.querySelectorAll(
    'h2.om-major-heading, h2.om-major-heading *, .om-major-heading, .toc-line.l1, .toc-line.l1 span, .toc-line.l1 .toc-num, .toc-line.l1 .toc-title, .toc-line.l1 .toc-page'
  );
  nodes.forEach((el) => {
    (el as HTMLElement).style.setProperty('color', color, 'important');
  });
}
