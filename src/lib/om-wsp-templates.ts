/** Official Written Spec templates. Add rows here when a new book is baked. */

export type WspOfficialId = 'wsp-blank' | 'wsp-endurance';

export type WspTemplateMeta = {
  id: WspOfficialId;
  label: string;
  hint: string;
};

export const WSP_OFFICIAL_TEMPLATES: readonly WspTemplateMeta[] = [
  {
    id: 'wsp-endurance',
    label: 'PS · Flowtronex · Written Spec · Endurance',
    hint: 'Full Endurance book. Issue a new number, then delete what this station does not have.',
  },
  {
    id: 'wsp-blank',
    label: 'PS · Flowtronex · Written Spec · Blank',
    hint: 'Endurance TOC only. Empty bodies.',
  },
];

export const DEFAULT_WSP_TEMPLATE_ID: WspOfficialId = 'wsp-endurance';

export function isWspOfficialId(id?: string | null): id is WspOfficialId {
  return id === 'wsp-blank' || id === 'wsp-endurance';
}

export function getWspTemplateMeta(id?: string | null): WspTemplateMeta | null {
  if (!isWspOfficialId(id)) return null;
  return WSP_OFFICIAL_TEMPLATES.find((t) => t.id === id) || null;
}
