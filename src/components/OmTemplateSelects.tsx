'use client';

import { WetOmTemplateSelect } from './WetOmTemplateSelect';
import { PsOmTemplateSelect } from './PsOmTemplateSelect';
import type { WetTemplateId } from '@/lib/om-wet-templates';
import type { PsTemplateId } from '@/lib/om-ps-templates';

export function OmTemplateSelects(props: {
  projectType: string | null;
  wetTemplateId: WetTemplateId | '';
  onWetChange: (id: WetTemplateId | '') => void;
  psTemplateId: PsTemplateId | '';
  onPsChange: (id: PsTemplateId | '') => void;
}) {
  if (props.projectType === 'TRT') {
    return (
      <WetOmTemplateSelect
        value={props.wetTemplateId}
        onChange={(id) => props.onWetChange((id || '') as WetTemplateId | '')}
        required
      />
    );
  }
  if (props.projectType === 'PS') {
    return (
      <PsOmTemplateSelect
        value={props.psTemplateId}
        onChange={(id) => props.onPsChange((id || '') as PsTemplateId | '')}
        required
      />
    );
  }
  return null;
}
