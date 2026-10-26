'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  WET_PICKER_OPTIONS,
  type WetTemplateId,
  getWetTemplateMeta,
} from '@/lib/om-wet-templates';
import { listUserTemplates, subscribeUserTemplates } from '@/lib/om-user-templates';

type Props = {
  value: WetTemplateId | string;
  onChange: (id: WetTemplateId | string) => void;
  required?: boolean;
};

export function WetOmTemplateSelect({ value, onChange, required = true }: Props) {
  const { data } = useSession();
  const email = data?.user?.email || '';
  const [tick, setTick] = useState(0);
  useEffect(() => subscribeUserTemplates(() => setTick((n) => n + 1)), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick forces a re-read of stored user templates
  const mine = useMemo(() => listUserTemplates(email, 'TRT'), [email, tick]);
  const meta = getWetTemplateMeta(value || null);
  const mineHit = mine.find((t) => t.id === value);

  return (
    <div className="mt-3.5 max-w-lg">
      <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">
        WET System O&M Template{' '}
        {required ? <span className="text-mci-red">*</span> : null}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red bg-white"
      >
        <option value="">Select system template…</option>
        {WET_PICKER_OPTIONS.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
        {meta && !WET_PICKER_OPTIONS.some((t) => t.id === meta.id) ? (
          // A value set elsewhere to a template the picker no longer offers stays visible and selected.
          <option value={meta.id}>{meta.label}</option>
        ) : null}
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
      {mineHit ? (
        <p className="text-[11px] text-gray-500 mt-1">{mineHit.hint}</p>
      ) : meta ? (
        <p className="text-[11px] text-gray-500 mt-1">{meta.hint}</p>
      ) : (
        <p className="text-[11px] text-amber-700 mt-1">
          Required for TRT — chooses the section structure and pre-filled standard text for this system
          type.
        </p>
      )}
    </div>
  );
}
