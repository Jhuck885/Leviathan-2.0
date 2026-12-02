'use client';

import { useState } from 'react';
import {
  defaultLegendText,
  legendEditText,
  normalizeSafetyLegend,
  resetLegendAll,
  resetLegendItem,
  resolveSafetyLegend,
  setLegendText,
  type SafetyLegendOverrides,
  type SafetyLegendType,
} from '@/lib/om-safety-legend';
import { SAFETY_LEGEND_DEFAULTS } from '@/lib/om-safety-legend-defaults';
import { otherSignalWords, SafetyPanelChip } from './SafetyPanelChip';

const btn =
  'text-[11px] font-semibold px-1.5 py-0.5 rounded border border-gray-300 bg-white hover:bg-gray-50 ' +
  'disabled:opacity-40 disabled:cursor-not-allowed';

/** Section 1.3 safety legend: label and definition per alert. Order, colour and symbol are fixed. */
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
          <button type="button" className={btn} onClick={() => onChange(resetLegendAll(value))}>
            Reset all to default
          </button>
        )}
      </div>
      {open && (
        <div className="px-3 pb-3 space-y-2">
          <p className="text-[11px] text-gray-500">
            Printed under 1.3 Safety Information, and in any section where + Safety Legend is added. Colours and
            symbols follow ANSI Z535 and can&apos;t be changed.
          </p>
          {rows.map((row) => {
            const type: SafetyLegendType = row.type;
            const edit = legendEditText(value, type);
            const def = defaultLegendText(type);
            const isDefault = edit.label === def.label && edit.definition === def.definition;
            const clash = otherSignalWords(type).find((w) => edit.label.trim().toUpperCase() === w);
            return (
              <div key={type} className="border border-gray-200 rounded p-2 flex gap-2 items-start">
                <SafetyPanelChip type={type} label={edit.label || def.label} compact className="mt-1 shrink-0" />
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
                  <p className="text-[10px] text-gray-500">
                    Colour and symbol follow the ANSI level and don&apos;t change when you rename it.
                  </p>
                  {clash ? (
                    <p className="text-[10px] text-amber-800" role="status">
                      This prints with {SAFETY_LEGEND_DEFAULTS.find((d) => d.type === type)?.label}&apos;s panel. Use
                      the {clash} row instead?
                    </p>
                  ) : null}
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
