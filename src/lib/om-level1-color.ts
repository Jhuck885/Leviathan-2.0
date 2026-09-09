/** Level 1 titles + TOC majors use division blue. Level 2/3 stay black. */

function headingNum(text: string): string {
  const m = String(text || '')
    .trim()
    .match(/^Section\s+(\d+(?:\.\d+)*)\b/i);
  return m ? m[1] : '';
}

function rgbToHex(input: string): string | null {
  const raw = String(input || '').trim();
  const hex = raw.match(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return '#' + h.toUpperCase();
  }
  const rgb = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!rgb) return null;
  const n = (v: string) => Math.max(0, Math.min(255, parseInt(v, 10))).toString(16).padStart(2, '0');
  return ('#' + n(rgb[1]) + n(rgb[2]) + n(rgb[3])).toUpperCase();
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

function stampInk(el: HTMLElement, hex: string) {
  el.style.setProperty('color', hex, 'important');
  el.style.setProperty('-webkit-text-fill-color', hex, 'important');
  el.style.setProperty('print-color-adjust', 'exact', 'important');
  el.style.setProperty('-webkit-print-color-adjust', 'exact', 'important');
  el.style.setProperty('color-adjust', 'exact', 'important');
}

/** Keep writer font colors through Chrome print / Save as PDF flattening. */
export function paintOmTextColors(doc: Document): void {
  doc.querySelectorAll<HTMLElement>('.om-color, span[data-color], a.om-link, font[color]').forEach((el) => {
    const fromData = (el.dataset.color || '').trim();
    const fromAttr = (el.getAttribute('color') || '').trim();
    const fromStyle = (el.style.color || '').trim();
    const hex = rgbToHex(fromData) || rgbToHex(fromAttr) || rgbToHex(fromStyle);
    if (!hex) return;
    stampInk(el, hex);
    el.querySelectorAll<HTMLElement>('span, a, font, strong, em').forEach((child) => stampInk(child, hex));
  });
}
