import type { OmTemplateBundle } from './om-template';
import { wspEmptyFieldMap, wspWrittenSpecsTemplate, WSP_FIELDS } from './om-template-wsp';
import { isUserTemplateId } from './om-user-templates';

export function brandedWspTemplate(
  projectType?: string,
  wspTemplateId?: string | null
): OmTemplateBundle {
  const base = wspWrittenSpecsTemplate();
  const wet = String(projectType || '').toUpperCase() === 'TRT';
  const id = String(wspTemplateId || '');
  const user = isUserTemplateId(id);
  const blank = user || id === 'wsp-blank';
  return {
    ...base,
    brand: wet ? 'wet' : 'flowtronex',
    wetTemplateLabel: wet
      ? 'TRT · WET · Written Spec · Endurance'
      : id === 'wsp-blank'
        ? 'PS · Flowtronex · Written Spec · Blank'
        : 'PS · Flowtronex · Written Spec · Endurance',
    emptyFieldMap: () => (blank ? wspEmptyFieldMap() : { ...wspEmptyFieldMap(), ...WSP_FIELDS }),
  };
}
