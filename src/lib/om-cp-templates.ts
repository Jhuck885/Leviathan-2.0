/** MCI–CP O&M templates. Official bake: Internal VMS OMM. */

export type CpTemplateId = 'blank' | 'cp-vms-omm';

export type CpTemplateMeta = {
  id: CpTemplateId;
  label: string;
  hint: string;
};

export const CP_OM_TEMPLATES: readonly CpTemplateMeta[] = [
  {
    id: 'cp-vms-omm',
    label: 'CP \u00b7 Internal \u00b7 VMS OMM',
    hint: 'Official IFM VVB306 vibration-monitoring procedure. Edit for the job. Do not reuse the 000001 number.',
  },
  {
    id: 'blank',
    label: 'CP \u00b7 OMM \u00b7 Blank',
    hint: 'Cover + Section 1 only.',
  },
] as const;

export const DEFAULT_CP_TEMPLATE_ID: CpTemplateId = 'cp-vms-omm';

export function isCpVmsTemplate(id?: string | null): boolean {
  return id === 'cp-vms-omm';
}

export function isCpTemplateId(id?: string | null): boolean {
  return id === 'blank' || id === 'cp-vms-omm';
}

export function normalizeCpTemplateId(id?: string | null): CpTemplateId {
  if (id === 'blank') return 'blank';
  return 'cp-vms-omm';
}

export function getCpTemplateMeta(id?: string | null): CpTemplateMeta | null {
  return CP_OM_TEMPLATES.find((t) => t.id === id) || null;
}
