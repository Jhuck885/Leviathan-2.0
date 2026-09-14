import type { OmTemplateBundle } from './om-template';
import { wspEmptyFieldMap, wspWrittenSpecsTemplate, WSP_FIELDS } from './om-template-wsp';

export function brandedWspTemplate(
  projectType?: string,
  wspTemplateId?: string | null
): OmTemplateBundle {
  const base = wspWrittenSpecsTemplate();
  const wet = String(projectType || '').toUpperCase() === 'TRT';
  const id = String(wspTemplateId || '');
  const blank = wet || id === 'wsp-blank' || id === 'wsp-trt-blank';
  return {
    ...base,
    brand: wet ? 'wet' : 'flowtronex',
    wetTemplateLabel: wet
      ? 'TRT · WET · Written Spec · Blank'
      : id === 'wsp-blank'
        ? 'PS · Flowtronex · Written Spec · Blank'
        : 'PS · Flowtronex · Written Spec · Endurance',
    emptyFieldMap: () => (blank ? wspEmptyFieldMap() : { ...wspEmptyFieldMap(), ...WSP_FIELDS }),
  };
}
