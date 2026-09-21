'use client';

import { WetOmTemplateSelect } from './WetOmTemplateSelect';
import { PsOmTemplateSelect } from './PsOmTemplateSelect';
import type { WetTemplateId } from '@/lib/om-wet-templates';
import type { PsTemplateId } from '@/lib/om-ps-templates';
import { CP_OM_TEMPLATES, type CpTemplateId } from '@/lib/om-cp-templates';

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
  if (props.projectType === 'CP') {
    return (
      <div className="mt-3.5 max-w-lg">
        <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">
          CP OMM Template <span className="text-mci-red">*</span>
        </label>
        <select
          value={props.psTemplateId || 'cp-vms-omm'}
          onChange={(e) => props.onPsChange(e.target.value as CpTemplateId)}
          className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red bg-white"
        >
          {CP_OM_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <p className="text-[11px] text-gray-500 mt-1">
          Official bake is Internal VMS OMM (IFM VVB306). Pick Blank only for a new empty book.
        </p>
      </div>
    );
  }
  return null;
}
