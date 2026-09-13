'use client';

import { useMemo } from 'react';
import { useSession } from 'next-auth/react';
import { WSP_OFFICIAL_TEMPLATES, getWspTemplateMeta } from '@/lib/om-wsp-templates';
import { listUserTemplates, isUserTemplateId } from '@/lib/om-user-templates';

type Props = {
  value: string;
  onChange: (id: string) => void;
  required?: boolean;
};

export function WspTemplateSelect({ value, onChange, required = true }: Props) {
  const { data } = useSession();
  const email = data?.user?.email || '';
  const mine = useMemo(() => listUserTemplates(email, 'PS', 'WSP'), [email]);
  const official = getWspTemplateMeta(value || null);
  const mineHit = mine.find((t) => t.id === value);

  return (
    <div className="mt-3.5 max-w-lg">
      <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">
        Written Specs Template {required ? <span className="text-mci-red">*</span> : null}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red bg-white"
      >
        <option value="">Select template…</option>
        {WSP_OFFICIAL_TEMPLATES.map((t) => (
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
      ) : official ? (
        <p className="text-[11px] text-gray-500 mt-1">{official.hint}</p>
      ) : isUserTemplateId(value) ? (
        <p className="text-[11px] text-gray-500 mt-1">Saved Written Specs skeleton.</p>
      ) : (
        <p className="text-[11px] text-amber-700 mt-1">
          Required for WSP. Blank starts empty. Save as Template keeps your skeleton for the next number.
        </p>
      )}
    </div>
  );
}
