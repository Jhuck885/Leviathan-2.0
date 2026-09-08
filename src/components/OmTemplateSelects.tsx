'use client';

import { WetOmTemplateSelect } from './WetOmTemplateSelect';
import { PsOmTemplateSelect } from './PsOmTemplateSelect';
import type { WetTemplateId } from '@/lib/om-wet-templates';
import type { PsTemplateId } from '@/lib/om-ps-templates';

export function OmTemplateSelects(props: {
  projectType: string | null;
  wetTemplateId: WetTemplateId | '';
  onWetChange: (id: WetTemplateId | '' | string) => void;
  psTemplateId: PsTemplateId | '';
  onPsChange: (id: PsTemplateId | '' | string) => void;
}) {
  if (props.projectType === 'TRT') {
    return (
      <WetOmTemplateSelect
        value={props.wetTemplateId}
        onChange={(id) => props.onWetChange(id)}
        required
      />
    );
  }
  if (props.projectType === 'PS') {
    return (
      <PsOmTemplateSelect
        value={props.psTemplateId}
        onChange={(id) => props.onPsChange(id)}
        required
      />
    );
  }
  return null;
}
