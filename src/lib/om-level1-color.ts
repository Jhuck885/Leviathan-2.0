/** Level 1 titles + TOC majors use division blue. Level 2/3 stay black. */

function headingNum(text: string): string {
  const m = String(text || '')
    .trim()
    .match(/^Section\s+(\d+(?:\.\d+)*)\b/i);
  return m ? m[1] : '';
}

export function paintLevel1BrandBlue(doc: Document, blue: string): void {
  const color = blue || '#00468B';
  let firstMajor = true;

  doc.querySelectorAll('h2, h3, h4').forEach((node) => {
    const el = node as HTMLElement;
    const num = headingNum(el.textContent || '');
    const isSectionHeading = !!num;
    const isMajor =
      isSectionHeading &&
      !num.includes('.') &&
      (el.classList.contains('om-major-heading') || el.tagName === 'H2');
    const isSub = isSectionHeading && num.includes('.');

    if (isMajor) {
      el.style.setProperty('color', color, 'important');
      el.querySelectorAll('strong, span').forEach((child) => {
        (child as HTMLElement).style.setProperty('color', color, 'important');
      });
      if (firstMajor) {
        firstMajor = false;
      } else {
        el.style.setProperty('page-break-before', 'always', 'important');
        el.style.setProperty('break-before', 'page', 'important');
      }
      return;
    }

    if (isSub || el.classList.contains('om-sub-heading')) {
      el.style.setProperty('color', '#111111', 'important');
      el.querySelectorAll('strong, span').forEach((child) => {
        (child as HTMLElement).style.setProperty('color', '#111111', 'important');
      });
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

/** Keep {color:#hex} spans and links the writer set — print CSS otherwise flattens to #111. */
export function paintOmTextColors(doc: Document): void {
  doc.querySelectorAll<HTMLElement>('.om-color, span[data-color], a.om-link').forEach((el) => {
    const fromData = (el.dataset.color || '').trim();
    const fromStyle = (el.style.color || '').trim();
    const hex = fromData || fromStyle;
    if (!hex) return;
    el.style.setProperty('color', hex, 'important');
    el.style.setProperty('-webkit-print-color-adjust', 'exact', 'important');
    el.style.setProperty('print-color-adjust', 'exact', 'important');
  });
}
