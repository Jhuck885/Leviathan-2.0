'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { WetOmTemplateSelect } from './WetOmTemplateSelect';
import { PsOmTemplateSelect } from './PsOmTemplateSelect';
import type { WetTemplateId } from '@/lib/om-wet-templates';
import { CP_OM_TEMPLATES } from '@/lib/om-cp-templates';
import { listUserTemplates, subscribeUserTemplates } from '@/lib/om-user-templates';

function CpOmTemplateSelect(props: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { data } = useSession();
  const email = data?.user?.email || '';
  const [tick, setTick] = useState(0);
  useEffect(() => subscribeUserTemplates(() => setTick((n) => n + 1)), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick forces a re-read of stored user templates
  const mine = useMemo(() => listUserTemplates(email, 'CP'), [email, tick]);
  const mineHit = mine.find((t) => t.id === props.value);

  return (
    <div className="mt-3.5 max-w-lg">
      <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">
        CP OMM Template <span className="text-mci-red">*</span>
      </label>
      <select
        value={props.value || 'cp-vms-omm'}
        onChange={(e) => props.onChange(e.target.value)}
        className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red bg-white"
      >
        {CP_OM_TEMPLATES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
        {mine.length ? (
          <optgroup label="My templates">
            {mine.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
      <p className="text-[11px] text-gray-500 mt-1">
        {mineHit
          ? mineHit.hint
          : 'Official bake is Internal VMS OMM (IFM VVB306). Pick Blank only for a new empty book.'}
      </p>
    </div>
  );
}

export function OmTemplateSelects(props: {
  projectType: string | null;
  wetTemplateId: WetTemplateId | '';
  onWetChange: (id: WetTemplateId | '') => void;
  psTemplateId: string;
  onPsChange: (id: string) => void;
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
        onChange={(id) => props.onPsChange(id || '')}
        required
      />
    );
  }
  if (props.projectType === 'CP') {
    return (
      <CpOmTemplateSelect
        value={props.psTemplateId}
        onChange={(id) => props.onPsChange(id)}
      />
    );
  }
  return null;
}
