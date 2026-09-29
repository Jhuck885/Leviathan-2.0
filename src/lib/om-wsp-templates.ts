/** Official Written Spec templates. Add a row when a new book is baked. */

export type WspOfficialId = 'wsp-blank' | 'wsp-endurance' | 'wsp-trt-blank';

export type WspTemplateMeta = {
  id: WspOfficialId;
  label: string;
  hint: string;
  projectType: 'PS' | 'TRT';
};

export const WSP_OFFICIAL_TEMPLATES: readonly WspTemplateMeta[] = [
  {
    id: 'wsp-endurance',
    projectType: 'PS',
    label: 'PS · Flowtronex · Written Spec · Endurance',
    hint: 'Full Endurance book. Issue a new number, then delete what this station does not have.',
  },
  {
    id: 'wsp-blank',
    projectType: 'PS',
    label: 'PS · Flowtronex · Written Spec · Blank',
    hint: 'Endurance TOC only. Empty bodies.',
  },
  {
    id: 'wsp-trt-blank',
    projectType: 'TRT',
    label: 'TRT · WET · Written Spec · Endurance',
    hint: 'Flowtronex Endurance book with the WET logo and color. Edit it for the plant. Replace this with the WET snapshot when that book is finished.',
  },
];

export function wspTemplatesForProject(projectType?: string | null): readonly WspTemplateMeta[] {
  const t = String(projectType || '').toUpperCase();
  if (t === 'TRT') return WSP_OFFICIAL_TEMPLATES.filter((x) => x.projectType === 'TRT');
  return WSP_OFFICIAL_TEMPLATES.filter((x) => x.projectType === 'PS');
}

export function defaultWspTemplateId(projectType?: string | null): WspOfficialId {
  return String(projectType || '').toUpperCase() === 'TRT' ? 'wsp-trt-blank' : 'wsp-endurance';
}

export const DEFAULT_WSP_TEMPLATE_ID: WspOfficialId = 'wsp-endurance';

export function isWspOfficialId(id?: string | null): id is WspOfficialId {
  return id === 'wsp-blank' || id === 'wsp-endurance' || id === 'wsp-trt-blank';
}

export function getWspTemplateMeta(id?: string | null): WspTemplateMeta | null {
  if (!isWspOfficialId(id)) return null;
  return WSP_OFFICIAL_TEMPLATES.find((t) => t.id === id) || null;
}
