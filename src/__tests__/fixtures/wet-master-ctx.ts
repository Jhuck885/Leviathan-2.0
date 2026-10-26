/**
 * Shape of the saved ctx on the WET O&M master (UNNUMBERED-cnztfb3wvftg6ete7ccg), read read-only
 * from prod on Oct 26 2026: field values only, no book content. It is typed PS with the PS go-by
 * outline and carries no WET marker (no wetTemplateId, no division); the row's templateId column
 * is "blank".
 */
export const WET_MASTER_KEY = 'UNNUMBERED-cnztfb3wvftg6ete7ccg';

export const wetMasterCtx = (): Record<string, unknown> => ({
  client: '',
  docType: 'OMM',
  revision: '',
  description: '',
  docTypeName: 'O&M Manual',
  projectType: 'PS',
  manualStatus: 'Master',
  psTemplateId: 'ps-go-by',
  blankDocument: false,
  projectNumber: '',
  revisionLabel: '',
  documentNumber: WET_MASTER_KEY,
  sectionOverrides: { hidden: [], titles: {}, numbers: {}, omitToc: false, landscape: [] },
});

export const WET_MASTER_TEMPLATE_COLUMN = 'blank';
