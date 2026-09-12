/**
 * Engineering disciplines and document types.
 * Extracted from the original index.html – do not rewrite the domain rules.
 * Later: move into ConfigRepository so Document Control can edit without code changes.
 */

export const DISCIPLINE_NAMES: Record<string, string> = {
  PR: 'Process',
  PI: 'P&ID / Piping',
  ME: 'Mechanical',
  EL: 'Electrical',
  IC: 'Instrumentation',
  CV: 'Civil / Structural',
  AR: 'Architecture',
  HS: 'HSE',
  PM: 'Proj. Management',
  PU: 'Procurement',
  QA: 'Quality',
  EN: 'Environmental',
};

export const ENGINEERING_TYPES: Record<string, [string, string][]> = {
  PR: [
    ['PFD', 'Process Flow Diagram'],
    ['BFD', 'Block Flow Diagram'],
    ['HMB', 'Heat & Mass Balance'],
    ['UFD', 'Utility Flow Diagram'],
    ['PHD', 'Process Hydraulics'],
  ],
  PI: [
    ['PID', 'Piping & Instrumentation Diagram'],
    ['PIS', 'Piping Isometric'],
    ['PIL', 'Line Designation Table'],
    ['PIP', 'Pipe Class Spec'],
    ['PSS', 'P&ID Symbol Sheet'],
    ['VDL', 'Vendor Drawing List'],
  ],
  ME: [
    ['GGA', 'General Arrangement'],
    ['GGS', 'Equipment Schedule'],
    ['DDS', 'Datasheet'],
    ['SPE', 'Specification'],
    ['DRW', 'Drawing'],
    ['CAL', 'Calculation'],
    ['REP', 'Report'],
    ['MTO', 'Material Take-Off'],
  ],
  EL: [
    ['SLD', 'Single Line Diagram'],
    ['ELD', 'Electrical Layout'],
    ['ELC', 'Cable Schedule'],
    ['LAY', 'Equipment Layout'],
    ['SPE', 'Specification'],
    ['CAL', 'Calculation'],
  ],
  IC: [
    ['CSH', 'Cause & Effect Sheet'],
    ['LOP', 'List of I/O Points'],
    ['ILD', 'Instrument Loop Diagram'],
    ['ILS', 'Instrument Schedule'],
    ['HOA', 'Hook-Up Drawing'],
    ['DBS', 'DCS Block Schedule'],
    ['FDS', 'Functional Design Spec'],
  ],
  CV: [
    ['FND', 'Foundation Layout'],
    ['STR', 'Structural Drawing'],
    ['DET', 'Detail Drawing'],
    ['GEO', 'Geotechnical Report'],
    ['SRV', 'Survey'],
    ['CAL', 'Calculation'],
    ['SPE', 'Specification'],
  ],
  AR: [
    ['GAP', 'General Arrangement Plan'],
    ['ELP', 'Elevation'],
    ['SEC', 'Section'],
    ['SPE', 'Specification'],
    ['FFL', 'Finished Floor Level'],
    ['SAR', 'Schedule of Areas'],
  ],
  HS: [
    ['HAZ', 'HAZOP Study'],
    ['ERA', 'Emergency Response Plan'],
    ['JSA', 'Job Safety Analysis'],
    ['SMP', 'Safety Management Plan'],
    ['HRP', 'Hazard Register'],
    ['MSD', 'Material Safety Datasheet'],
  ],
  PM: [
    ['PEP', 'Project Execution Plan'],
    ['PES', 'Project Schedule'],
    ['RFI', 'Request for Information'],
    ['MOM', 'Minutes of Meeting'],
    ['REP', 'Report'],
    ['RIS', 'Risk Register'],
  ],
  PU: [
    ['RFQ', 'Request for Quotation'],
    ['ITB', 'Invitation to Bid'],
    ['PRR', 'Procurement Register'],
    ['VDL', 'Vendor Drawing List'],
    ['INS', 'Inspection Report'],
  ],
  QA: [
    ['QMP', 'Quality Management Plan'],
    ['ITP', 'Inspection & Test Plan'],
    ['NCR', 'Non-Conformance Report'],
    ['QAP', 'Quality Assurance Plan'],
    ['CHK', 'Checklist'],
    ['AUD', 'Audit Report'],
  ],
  EN: [
    ['EIA', 'Environmental Impact Assessment'],
    ['EMP', 'Environmental Management Plan'],
    ['WMP', 'Waste Management Plan'],
    ['ASB', 'Asbestos Register'],
    ['HZM', 'Hazardous Material Register'],
  ],
};

/** Published Procedure dropdown — SOP + MNT only until other books are baked. */
export const PROCEDURE_TYPES: [string, string][] = [
  ['SOP', 'Standard Operating Procedure'],
  ['MNT', 'Maintenance Manual'],
];

/** Hidden procedure codes so old register rows still resolve a name. */
export const PARKED_PROCEDURE_TYPES: [string, string][] = [
  ['EOP', 'Emergency Operating Procedure'],
  ['STA', 'Start-up Procedure'],
  ['SHD', 'Shutdown Procedure'],
  ['CAL', 'Calibration Procedure'],
  ['INS', 'Inspection Procedure'],
  ['TST', 'Test Procedure'],
  ['SAF', 'Safety Procedure'],
  ['CLN', 'Cleaning Procedure'],
];

export function procedureTypeName(code: string | undefined | null): string {
  if (!code) return '';
  const hit =
    PROCEDURE_TYPES.find(([c]) => c === code) ||
    PARKED_PROCEDURE_TYPES.find(([c]) => c === code);
  return hit ? hit[1] : code;
}

/** Published O&M category dropdown — OMM only until other books are baked. */
export const OM_DOC_TYPES: [string, string][] = [['OMM', 'O&M Manual']];

/** Hidden O&M codes so old register rows still resolve a name. */
export const PARKED_OM_DOC_TYPES: [string, string][] = [
  ['OPG', 'Operations Guide'],
  ['MMG', 'Maintenance Manual'],
  ['TSG', 'Troubleshooting Guide'],
  ['SPC', 'Spare Parts Catalogue'],
  ['WRN', 'Warranty Register'],
  ['ASB', 'As-Built Document'],
  ['TRN', 'Training Manual'],
];

export function omDocTypeName(code: string | undefined | null): string {
  if (!code) return '';
  const hit =
    OM_DOC_TYPES.find(([c]) => c === code) || PARKED_OM_DOC_TYPES.find(([c]) => c === code);
  return hit ? hit[1] : code;
}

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
