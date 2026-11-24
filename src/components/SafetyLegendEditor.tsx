'use client';

import { useState } from 'react';
import { SAFETY_ICON_DATA } from '@/lib/om-safety-icons';
import {
  defaultLegendText,
  legendEditText,
  moveLegendItem,
  normalizeSafetyLegend,
  resetLegendItem,
  resolveSafetyLegend,
  setLegendText,
  type SafetyLegendOverrides,
  type SafetyLegendType,
} from '@/lib/om-safety-legend';

const btn =
  'text-[11px] font-semibold px-1.5 py-0.5 rounded border border-gray-300 bg-white hover:bg-gray-50 ' +
  'disabled:opacity-40 disabled:cursor-not-allowed';

/** Section 1.3 safety legend: label, definition and order per alert. Only changes are stored. */
export function SafetyLegendEditor({
  value,
  onChange,
}: {
  value: SafetyLegendOverrides | undefined;
  onChange: (next: SafetyLegendOverrides | undefined) => void;
}) {
  // Opens with its section, like every subsection: closed, it looked like the one section left shut.
  const [open, setOpen] = useState(true);
  const rows = resolveSafetyLegend(value);
  const changed = !!normalizeSafetyLegend(value);

  return (
    <div className="border border-gray-200 rounded-md bg-white" data-testid="safety-legend-editor">
      <div className="flex items-center justify-between px-3 py-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="text-xs font-semibold text-gray-800 flex items-center gap-1"
          aria-expanded={open}
        >
          <span className="text-gray-600">{open ? '\u25be' : '\u25b8'}</span>
          Safety legend
          {changed && <span className="ml-1 text-[10px] font-normal text-gray-500">(edited)</span>}
        </button>
        {open && changed && (
          <button type="button" className={btn} onClick={() => onChange(undefined)}>
            Reset all to default
          </button>
        )}
      </div>
      {open && (
        <div className="px-3 pb-3 space-y-2">
          <p className="text-[11px] text-gray-500">
            Printed under 1.3 Safety Information, and in any section where + Safety Legend is added. Icons stay as they are; a blank field prints the default text.
          </p>
          {rows.map((row, i) => {
            const type: SafetyLegendType = row.type;
            const edit = legendEditText(value, type);
            const def = defaultLegendText(type);
            const isDefault = edit.label === def.label && edit.definition === def.definition;
            return (
              <div key={type} className="border border-gray-200 rounded p-2 flex gap-2 items-start">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={SAFETY_ICON_DATA[type]} alt={type} width={28} height={28} className="mt-1 shrink-0" />
                <div className="flex-1 space-y-1">
                  <input
                    type="text"
                    aria-label={`${type} label`}
                    value={edit.label}
                    placeholder={def.label}
                    maxLength={60}
                    onChange={(e) => onChange(setLegendText(value, type, 'label', e.target.value))}
                    className="w-full text-xs font-bold border border-gray-300 rounded px-2 py-1"
                  />
                  <textarea
                    aria-label={`${type} definition`}
                    value={edit.definition}
                    placeholder={def.definition}
                    maxLength={1000}
                    rows={2}
                    onChange={(e) => onChange(setLegendText(value, type, 'definition', e.target.value))}
                    className="w-full text-xs border border-gray-300 rounded px-2 py-1"
                  />
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <button
                    type="button"
                    className={btn}
                    aria-label={`Move ${type} up`}
                    disabled={i === 0}
                    onClick={() => onChange(moveLegendItem(value, type, -1))}
                  >
                    {'\u2191'}
                  </button>
                  <button
                    type="button"
                    className={btn}
                    aria-label={`Move ${type} down`}
                    disabled={i === rows.length - 1}
                    onClick={() => onChange(moveLegendItem(value, type, 1))}
                  >
                    {'\u2193'}
                  </button>
                  <button
                    type="button"
                    className={btn}
                    disabled={isDefault}
                    title="Restore the default label and definition"
                    onClick={() => onChange(resetLegendItem(value, type))}
                  >
                    Reset
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
