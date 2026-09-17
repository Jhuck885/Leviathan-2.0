import { MNT_FILTER_FIELDS, MNT_FILTER_MAJOR_TITLES } from './om-template-mnt-filter';

const DROP_TITLES =
  /^(System Description|Installation|Operation|General Maintenance|Troubleshooting Guide|Troubleshooting|Pump and Motors|Pumps and Motors|Mechanical Components|Electrical Components|Instrumentation|Mechanical and Electrical Drawings|HMI Screenshots and Navigation|APPENDIX)$/i;

const FILTER_MAJORS: { num: string; title: string; field: string }[] = [
  { num: '1', title: 'Purpose & Scope', field: 's1' },
  { num: '2', title: 'Safety and Hold Points', field: 's2' },
  { num: '3', title: 'Media Charge', field: 's3' },
  { num: '4', title: 'Tools and Materials at Tank(s)', field: 's4' },
  { num: '5', title: 'Pre-loading Inspection', field: 's5' },
  { num: '6', title: 'Gravel Loading', field: 's6' },
  { num: '7', title: 'Turbidex Loading', field: 's7' },
  { num: '8', title: 'Close-out, Soak, and First Classification Backwash', field: 's8' },
  { num: '9', title: 'Return to Service', field: 's9' },
  { num: '10', title: 'In-service Inspection', field: 's10' },
  { num: '11', title: 'Field Record', field: 's11' },
];

const PS_PACK_TITLES: Record<string, string> = {
  '5': 'Troubleshooting',
  '6': 'Pumps and Motors',
  '7': 'Mechanical Components',
  '8': 'Electrical Components',
  '9': 'Instrumentation Components',
  '10': 'Mechanical and Electrical Drawings',
  '11': 'APPENDIX',
};

const MNT_TITLE_RE =
  /^(Purpose & Scope|Safety and Hold Points|Media Charge|Tools and Materials|Pre-loading Inspection|Gravel Loading|Turbidex Loading|Close-out|Return to Service|In-service Inspection|Field Record)/i;

const MNT_BANNER = 'PLANT MAINTENANCE PROCEDURE';
const COVER_BANNER_RE =
  /^(OPERATION AND MAINTENANCE MANUAL|FILTER MAINTENANCE MANUAL|PLANT MAINTENANCE PROCEDURE)$/i;

function headingTitle(text: string): string {
  return String(text || '')
    .replace(/^Section\s+\d+(?:\.\d+)*\s+/i, '')
    .trim();
}

function headingNum(text: string): string {
  const m = String(text || '')
    .trim()
    .match(/^Section\s+(\d+(?:\.\d+)*)\b/i);
  return m ? m[1] : '';
}

function numParts(num: string): number[] {
  return String(num)
    .split('.')
    .map((p) => parseInt(p, 10) || 0);
}

function compareNums(a: string, b: string): number {
  const aa = numParts(a);
  const bb = numParts(b);
  const len = Math.max(aa.length, bb.length);
  for (let i = 0; i < len; i++) {
    const d = (aa[i] || 0) - (bb[i] || 0);
    if (d) return d;
  }
  return 0;
}

export function isMntFilterExport(filename: string, html: string): boolean {
  const src = `${filename}\n${html.slice(0, 12000)}`;
  if (/MCI\s*[–—-]\s*PS\b/i.test(src)) return false;
  if (/(?:-|–|—)MNT(?:-|–|—)/i.test(src)) return true;
  if (/\bMNT\b/.test(filename)) return true;
  return false;
}

function makeH2(doc: Document, num: string, title: string): HTMLElement {
  const h = doc.createElement('h2');
  h.className = 'om-major-heading';
  h.innerHTML = `<strong style="color:#17B0E6;">Section ${num} ${title}</strong>`;
  return h;
}

function makePara(doc: Document, text: string): HTMLElement | null {
  const t = (text || '').trim();
  if (!t) return null;
  const p = doc.createElement('p');
  p.className = 'om-body-p';
  p.style.whiteSpace = 'pre-wrap';
  p.textContent = t;
  return p;
}

function findHeading(root: Element, num: string): HTMLElement | null {
  const all = Array.from(root.querySelectorAll('h2,h3,h4')) as HTMLElement[];
  return all.find((h) => headingNum(h.textContent || '') === num) || null;
}

function firstHeadingAfter(root: Element, num: string): HTMLElement | null {
  const all = Array.from(root.querySelectorAll('h2,h3,h4')) as HTMLElement[];
  for (const h of all) {
    const n = headingNum(h.textContent || '');
    if (n && compareNums(n, num) > 0) return h;
  }
  return null;
}

/** PS books that inherited MNT titles/cover from a prior template. */
export function restorePsFromMntBleed(doc: Document): void {
  const cover = doc.querySelector('.om-cover');
  if (cover) {
    const ps = Array.from(cover.querySelectorAll('p'));
    let banner: HTMLElement | null = null;
    ps.forEach((p) => {
      const t = (p.textContent || '').trim();
      if (/^OPERATION AND MAINTENANCE MANUAL$/i.test(t)) banner = p as HTMLElement;
      if (/^(FILTER MAINTENANCE MANUAL|PLANT MAINTENANCE PROCEDURE)$/i.test(t)) {
        if (banner) p.parentElement?.removeChild(p);
        else {
          p.textContent = 'OPERATION AND MAINTENANCE MANUAL';
          banner = p as HTMLElement;
        }
      }
    });
  }

  Array.from(doc.querySelectorAll('h2')).forEach((h) => {
    const num = headingNum(h.textContent || '');
    if (!num || num.includes('.')) return;
    const official = PS_PACK_TITLES[num];
    if (!official) return;
    const title = headingTitle(h.textContent || '');
    if (!MNT_TITLE_RE.test(title)) return;
    h.className = 'om-major-heading';
    h.innerHTML = `<strong>Section ${num} ${official}</strong>`;
  });
}

export function pruneMntResiduals(doc: Document): void {
  const coverPs = Array.from(doc.querySelectorAll('.om-cover p'));
  const banners = coverPs.filter((p) => COVER_BANNER_RE.test((p.textContent || '').trim()));
  if (banners.length) {
    banners[0].textContent = MNT_BANNER;
    banners.slice(1).forEach((p) => p.remove());
  }

  Array.from(doc.querySelectorAll('h2.om-major-heading')).forEach((h) => {
    const title = headingTitle(h.textContent || '');
    if (/^System Description$/i.test(title)) {
      h.innerHTML = `<strong style="color:#17B0E6;">Section 2 Safety and Hold Points</strong>`;
    }
  });

  const headings = Array.from(doc.querySelectorAll('h2, h3, h4'));
  headings.forEach((h) => {
    if (!DROP_TITLES.test(headingTitle(h.textContent || ''))) return;
    let n = h.nextElementSibling;
    h.parentElement?.removeChild(h);
    while (n && !/^H[1-4]$/.test(n.tagName)) {
      const next = n.nextElementSibling;
      n.parentElement?.removeChild(n);
      n = next;
    }
  });

  const root =
    (doc.querySelector('.om-body') as HTMLElement) || (doc.getElementById('om-root') as HTMLElement);
  if (!root) return;

  FILTER_MAJORS.forEach((maj) => {
    if (findHeading(root, maj.num)) return;
    const title = MNT_FILTER_MAJOR_TITLES[parseInt(maj.num, 10)] || maj.title;
    const h = makeH2(doc, maj.num, title);
    const seed = makePara(doc, MNT_FILTER_FIELDS[maj.field] || '');
    const before = firstHeadingAfter(root, maj.num);
    if (before && before.parentElement) {
      before.parentElement.insertBefore(h, before);
      if (seed) before.parentElement.insertBefore(seed, before);
    } else {
      root.appendChild(h);
      if (seed) root.appendChild(seed);
    }
  });

  Array.from(doc.querySelectorAll('.om-toc .toc-page')).forEach((el) => {
    if ((el.textContent || '').trim() === 'X') el.textContent = '';
  });
}
