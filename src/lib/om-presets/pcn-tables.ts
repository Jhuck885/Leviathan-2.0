/** Official PCN tables. Seeded once. Editable in the builder after that. */

import { type SectionTable, newTableId, equalColWidths } from '@/lib/om-media';

function makeTable(title: string, headers: string[], rows: string[][]): SectionTable {
  return {
    id: newTableId(),
    title,
    headers,
    colWidths: equalColWidths(headers.length),
    rows,
  };
}

const DEPARTMENTS = [
  'Sales',
  'Controls Engineering',
  'Electrical Engineering',
  'Mechanical Engineering',
  'Application Engineering',
  'Product Development',
  'Finance/Accounting',
  'Procurement/Materials',
  'Manufacturing',
  'Customers',
  'Service Technician Network',
  'Aftermarket Support',
  'Project Management',
  'Administrative Team',
  'Information Technology (IT)',
  'Human Resources',
  'Shipping',
];

export function createPcnRevisionTable(): SectionTable {
  return makeTable(
    'Revision History Record',
    ['REV #', 'DESCRIPTION OF CHANGE', 'ISSUED BY', 'DATE'],
    [['0', 'CREATION OF DOCUMENT', '', '']]
  );
}

export function createPcnApprovalTable(): SectionTable {
  return makeTable(
    'Department Required to Review and Approve',
    ['DEPARTMENT REQUIRED TO REVIEW AND APPROVE', 'INITIALS', 'PRINTED NAME', 'DATE'],
    Array.from({ length: 8 }, () => ['', '', '', ''])
  );
}

export function createPcnChangeTypeTable(): SectionTable {
  return makeTable(
    'Type of Change',
    ['Type of Change', 'Mark'],
    [
      ['End of Life Notification', ''],
      ['Material Change', ''],
      ['Program Change', ''],
      ['Functional Change', ''],
      ['Design Change', ''],
      ['Manufacturing Change', ''],
      ['Other', ''],
    ]
  );
}

export function createPcnProductsTable(): SectionTable {
  return makeTable(
    'Products Affected',
    ['Product Family', 'Comments'],
    Array.from({ length: 6 }, () => ['', ''])
  );
}

export function createPcnDistributionTable(): SectionTable {
  return makeTable(
    'Distribution Permissions',
    ['Department/Entity', 'Allowed', 'Special Notes'],
    DEPARTMENTS.map((name) => [name, '', ''])
  );
}
