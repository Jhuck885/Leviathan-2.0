/** Level 1 titles + TOC majors use division blue. Level 2/3 stay black. */

function headingNum(text: string): string {
  const m = String(text || '').trim().match(/(?:^|\bSection\s+)(\d+(?:\.\d+)*)\b/i);
  return m ? m[1] : '';
}

export function paintLevel1BrandBlue(doc: Document, blue: string): void {
  const color = blue || '#00468B';
  let firstMajor = true;

  doc.querySelectorAll('h2, h3, h4').forEach((node) => {
    const el = node as HTMLElement;
    const num = headingNum(el.textContent || '');
    const dotted = num.includes('.');
    const isMajor = el.tagName === 'H2' && !dotted;
    const ink = isMajor ? color : '#111111';
    el.style.setProperty('color', ink, 'important');
    el.querySelectorAll('strong, span').forEach((child) => {
      (child as HTMLElement).style.setProperty('color', ink, 'important');
    });
    if (isMajor) {
      if (firstMajor) {
        firstMajor = false;
      } else {
        el.style.setProperty('page-break-before', 'always', 'important');
        el.style.setProperty('break-before', 'page', 'important');
      }
    }
  });

  doc.querySelectorAll('.toc-line').forEach((node) => {
    const el = node as HTMLElement;
    const isL1 = el.classList.contains('l1');
    const ink = isL1 ? color : '#111111';
    el.style.setProperty('color', ink, 'important');
    el.querySelectorAll('span').forEach((child) => {
      (child as HTMLElement).style.setProperty('color', ink, 'important');
    });
  });
}
