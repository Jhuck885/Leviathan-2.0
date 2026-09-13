/** Official Written Specs template picks. User copies live under My Written Specs. */

export type WspOfficialId = 'wsp-blank' | 'wsp-endurance';

export type WspTemplateMeta = {
  id: WspOfficialId;
  label: string;
  hint: string;
};

export const WSP_OFFICIAL_TEMPLATES: readonly WspTemplateMeta[] = [
  {
    id: 'wsp-blank',
    label: 'Blank Written Spec',
    hint: 'Endurance TOC only. Empty bodies so engineers add or delete what the job needs.',
  },
  {
    id: 'wsp-endurance',
    label: 'Endurance Go-By',
    hint: 'MCI Endurance PS Written Specs Template Rev. D structure.',
  },
];

export const DEFAULT_WSP_TEMPLATE_ID: WspOfficialId = 'wsp-blank';

export function isWspOfficialId(id?: string | null): id is WspOfficialId {
  return id === 'wsp-blank' || id === 'wsp-endurance';
}

export function getWspTemplateMeta(id?: string | null): WspTemplateMeta | null {
  if (!isWspOfficialId(id)) return null;
  return WSP_OFFICIAL_TEMPLATES.find((t) => t.id === id) || null;
}
