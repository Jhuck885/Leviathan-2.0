'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  WSP_OFFICIAL_TEMPLATES,
  getWspTemplateMeta,
  wspTemplatesForProject,
} from '@/lib/om-wsp-templates';
import { listUserTemplates, isUserTemplateId, subscribeUserTemplates } from '@/lib/om-user-templates';

type Props = {
  value: string;
  onChange: (id: string) => void;
  projectType?: string | null;
  required?: boolean;
};

export function WspTemplateSelect({ value, onChange, projectType, required = true }: Props) {
  const selectId = useId();
  const { data } = useSession();
  const email = data?.user?.email || '';
  const [tick, setTick] = useState(0);
  useEffect(() => subscribeUserTemplates(() => setTick((n) => n + 1)), []);
  const type = String(projectType || '').toUpperCase();
  const official = useMemo(
    () => (type ? wspTemplatesForProject(type) : WSP_OFFICIAL_TEMPLATES),
    [type]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick forces a re-read of stored user templates
  const minePs = useMemo(() => listUserTemplates(email, 'PS', 'WSP'), [email, tick]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick forces a re-read of stored user templates
  const mineTrt = useMemo(() => listUserTemplates(email, 'TRT', 'WSP'), [email, tick]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick forces a re-read of stored user templates
  const mineCp = useMemo(() => listUserTemplates(email, 'CP', 'WSP'), [email, tick]);
  const mine =
    type === 'TRT' ? mineTrt : type === 'PS' ? minePs : type === 'CP' ? mineCp : [...minePs, ...mineTrt, ...mineCp];
  const officialHit = getWspTemplateMeta(value || null);
  const mineHit = mine.find((t) => t.id === value);

  return (
    <div className="mt-3.5 max-w-lg">
      <label htmlFor={selectId} className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">
        Written Specs Template {required ? <span className="text-mci-red">*</span> : null}
      </label>
      <select
        id={selectId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red bg-white"
      >
        <option value="">Select template…</option>
        {official.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
        {mine.length ? (
          <optgroup label="My Written Specs">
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
      ) : officialHit ? (
        <p className="text-[11px] text-gray-500 mt-1">{officialHit.hint}</p>
      ) : isUserTemplateId(value) ? (
        <p className="text-[11px] text-gray-500 mt-1">Saved Written Specs skeleton.</p>
      ) : (
        <p className="text-[11px] text-amber-700 mt-1">
          Pick PS Flowtronex or TRT WET. WET uses the WET logo and WET deep blue (#1F58A5). Save a WET snapshot when the book is ready.
        </p>
      )}
    </div>
  );
}
