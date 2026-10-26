import { type OmTemplateBundle, ftxOmTemplate } from './om-template';
import { RO_TEMPLATE_ID, getWetTemplateMeta } from './om-wet-templates';

/**
 * Outline of the official WET RO Template. The WET master was built on the PS go-by outline (its
 * WET chapters are custom sections numbered between the fixed ones), so the RO Template keeps that
 * outline and only switches the brand to WET.
 */
export function roTemplateBundle(): OmTemplateBundle {
  return {
    ...ftxOmTemplate(),
    brand: 'wet',
    wetTemplateId: RO_TEMPLATE_ID,
    wetTemplateLabel: getWetTemplateMeta(RO_TEMPLATE_ID)?.label,
  };
}
