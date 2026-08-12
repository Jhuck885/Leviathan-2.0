'use client';

import {
  WET_OM_TEMPLATES,
  type WetTemplateId,
  getWetTemplateMeta,
} from '@/lib/om-wet-templates';

type Props = {
  value: WetTemplateId | '';
  onChange: (id: WetTemplateId | '') => void;
  required?: boolean;
};

/**
 * Required when generating MCI–TRT O&M numbers.
 * Loads the matching section skeleton + standard text in the builder.
 */
export function WetOmTemplateSelect({ value, onChange, required = true }: Props) {
  const meta = getWetTemplateMeta(value || null);

  return (
    <div className="mt-3.5 max-w-lg">
      <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">
        WET System O&M Template{' '}
        {required ? <span className="text-mci-red">*</span> : null}
      </label>
      <select
        value={value}
        onChange={(e) => onChange((e.target.value || '') as WetTemplateId | '')}
        className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red bg-white"
      >
        <option value="">Select system template…</option>
        {WET_OM_TEMPLATES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
      {meta ? (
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
