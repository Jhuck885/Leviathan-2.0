

export const DISCIPLINE_NAMES: Record<string, string> = {
  PM: 'Proj. Management',
};

export const ENGINEERING_TYPES: Record<string, [string, string][]> = {
  PM: [
    ['WSP', 'Written Specs'],
    ['PCN', 'Project Change Notification'],
  ],
};


export function engineeringTypesFor(
  projectType?: string | null,
  discipline?: string | null
): [string, string][] {
  const type = (projectType || '').toUpperCase();
  const disc = discipline || '';
  if (type === 'ENG' && disc === 'PM') {
    return [['PCN', 'Project Change Notification']];
  }
  const list = [...(ENGINEERING_TYPES[disc] || [])];
  if (type === 'CP' && disc === 'PM') {
    if (!list.some(([c]) => c === 'OMM')) list.push(['OMM', 'O&M Manual']);
  }
  return list;
}

export function isEngineeringOmm(
  category?: string | null,
  docType?: string | null
): boolean {
  return String(category || '') === 'eng' && String(docType || '').toUpperCase() === 'OMM';
}

export function isPcnDoc(
  category?: string | null,
  docType?: string | null
): boolean {
  return String(category || '') === 'eng' && String(docType || '').toUpperCase() === 'PCN';
}

export const PROCEDURE_TYPES: [string, string][] = [
  ['SOP', 'Standard Operating Procedure'],
  ['MNT', 'Maintenance Manual'],
];

export const OM_DOC_TYPES: [string, string][] = [['OMM', 'O&M Manual']];

/**
 * Display name for every document type code a number can end in (WS is the older code for WSP).
 * docTypeNameFor and parseDocumentNumber both read this, so a code that has a name also parses.
 */
export const DOC_TYPE_NAMES: Readonly<Record<string, string>> = {
  WSP: 'Written Specs',
  WS: 'Written Specs',
  PCN: 'Project Change Notification',
  OMM: 'O&M Manual',
  MNT: 'Plant Maintenance Procedure',
  SOP: 'Standard Operating Procedure',
};

export const REVISION_LABELS: Record<string, string> = {
  '0.1': 'Draft 1 – IFR',
  '0.2': 'Draft 2 – IFR',
  '0.3': 'Draft 3 – IFR',
  '0.4': 'Draft 4 – IFR',
  '0.5': 'Draft 5 – IFR',
  A: 'Rev A – IFA',
  B: 'Rev B – IFA',
  C: 'Rev C – IFA',
  D: 'Rev D – IFA',
  E: 'Rev E – IFA',
};

export const IFR_REVISIONS = ['0.1', '0.2', '0.3', '0.4', '0.5'] as const;
export const IFA_REVISIONS = ['A', 'B', 'C', 'D', 'E'] as const;
