/**
 * Product Change Notice. Separate from O&M and Written Specs.
 * Cover, revision history, and TOC are the generator's. This is the body after them.
 * Source: PCN-XXX template.
 */

import type { FixedSection, OmTemplateBundle, SectionGroup, TocEntry } from './om-template';

export function isPcnDocType(docType?: string | null, documentNumber?: string | null): boolean {
  const t = String(docType || '').toUpperCase();
  if (t === 'PCN') return true;
  return /^PCN[-–—]/i.test(String(documentNumber || '').trim());
}

const LETTER = [
  '{b}PRODUCT CHANGE NOTICE{/b}',
  '{b}PCN-XXX NAME IN CAPS{/b}',
  '',
  '{b}DISTRIBUTION PERMISSIONS: INTERNAL OR EXTERNAL ONLY OR MIXED*{/b}',
  '',
  '{i}*Detailed Distribution Details are on Last Page{/i}',
  '',
  '{b}Dear Valued Customers, Partners, & Team Members,{/b}',
  '',
  'We are committed to providing you with the highest quality products and services that meet your needs and exceed your expectations. At MCI, we take pride in being a leader in innovation and technology in our industry. To maintain our position, we are constantly improving our products based on feedback from our customers, field service network, and internal innovation campaigns.',
  '',
  'We believe that listening to our customers is the key to delivering the best products possible, and we value your feedback immensely. Our field service network provides us with valuable insights into how our products are used in real-world situations, and we take that feedback seriously in our product development process. Additionally, our internal innovation campaigns allow us to stay at the forefront of technological advancements in our industry.',
  '',
  'We want to assure you that our commitment to excellence and continuous improvement will always be our top priority. We are excited to share our latest product enhancements with you and look forward to continuing to provide you with innovative solutions that meet your evolving needs.',
  '',
  'Thank you for your continued support of Motor Controls Inc.',
  '',
  'Best regards,',
  '',
  '{i}MCI Engineering Team{/i}',
].join('\n');

export const PCN_MAJOR_TITLES: Record<number, string> = {
  1: 'Product Change Notice',
  2: 'Revision History',
  3: 'Review and Approval',
  4: 'Change Details',
  5: 'Description of Change',
  6: 'Reason for Change',
  7: 'Implementation Plan',
  8: 'Customer Impact',
  9: 'Special Tools Required',
  10: 'Additional Training Required',
  11: 'Distribution Permissions',
};

export const PCN_TOC: readonly TocEntry[] = [
  { num: '1', title: 'Product Change Notice', level: 1, page: 4 },
  { num: '2', title: 'Revision History', level: 1, page: 4 },
  { num: '3', title: 'Review and Approval', level: 1, page: 4 },
  { num: '4', title: 'Change Details', level: 1, page: 4 },
  { num: '4.1', title: 'Products Affected', level: 2, page: 4 },
  { num: '5', title: 'Description of Change', level: 1, page: 4 },
  { num: '6', title: 'Reason for Change', level: 1, page: 4 },
  { num: '7', title: 'Implementation Plan', level: 1, page: 4 },
  { num: '8', title: 'Customer Impact', level: 1, page: 4 },
  { num: '9', title: 'Special Tools Required', level: 1, page: 4 },
  { num: '10', title: 'Additional Training Required', level: 1, page: 4 },
  { num: '11', title: 'Distribution Permissions', level: 1, page: 4 },
];

function fieldId(num: string): string {
  return 's' + num.replace('.', '_');
}

export const PCN_FIXED: FixedSection[] = PCN_TOC.map((e) => [fieldId(e.num), e.level, e.num, e.title]);

export const PCN_GROUPS: SectionGroup[] = Object.keys(PCN_MAJOR_TITLES).map((k) => {
  const major = Number(k);
  const childFields: [string, string][] = PCN_FIXED.filter(([, , num]) =>
    String(num).startsWith(String(major) + '.')
  ).map(([id, , num, title]) => [id, `${num} ${title}`]);
  return {
    major,
    subs: childFields.length
      ? [{ key: String(major), label: PCN_MAJOR_TITLES[major], fields: childFields }]
      : [],
  };
});

export const PCN_FIELDS: Record<string, string> = {
  s1: LETTER,
  s4: 'PCN Number and Title: PCN-XXX\nNotification Launch Date:',
};

export function pcnEmptyFieldMap(): Record<string, string> {
  const m: Record<string, string> = {};
  PCN_FIXED.forEach(([id]) => {
    m[id] = PCN_FIELDS[id] || '';
  });
  return m;
}

export function pcnTemplate(): OmTemplateBundle {
  return {
    brand: 'flowtronex',
    wetTemplateLabel: 'Product Change Notice',
    majorSectionCount: 11,
    majorTitles: PCN_MAJOR_TITLES,
    parentHeadings: {},
    officialToc: PCN_TOC,
    fixed: PCN_FIXED,
    sectionGroups: PCN_GROUPS,
    fixedNumsForMajor: (major) =>
      PCN_FIXED.filter(([, , num]) => num === String(major) || num.startsWith(major + '.')).map(([, , num]) => num),
    emptyFieldMap: pcnEmptyFieldMap,
    isPackMajor: () => false,
  };
}
