'use client';

import {
  PS_OM_TEMPLATES,
  type PsTemplateId,
  getPsTemplateMeta,
} from '@/lib/om-ps-templates';

type Props = {
  value: PsTemplateId | '';
  onChange: (id: PsTemplateId | '') => void;
  required?: boolean;
};

/** Required when generating MCI–PS O&M numbers. */
export function PsOmTemplateSelect({ value, onChange, required = true }: Props) {
  const meta = getPsTemplateMeta(value || null);

  return (
    <div className="mt-3.5 max-w-lg">
      <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">
        Flowtronex System O&M Template{' '}
        {required ? <span className="text-mci-red">*</span> : null}
      </label>
      <select
        value={value}
        onChange={(e) => onChange((e.target.value || '') as PsTemplateId | '')}
        className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red bg-white"
      >
        <option value="">Select system template…</option>
        {PS_OM_TEMPLATES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
      {meta ? (
        <p className="text-[11px] text-gray-500 mt-1">{meta.hint}</p>
      ) : (
        <p className="text-[11px] text-amber-700 mt-1">
          Required for PS — loads the FTX Standard Turf MPC structure and standard text.
        </p>
      )}
    </div>
  );
}
