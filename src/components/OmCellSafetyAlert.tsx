'use client';

import { useState } from 'react';
import type { SafetyAlertType } from '@/lib/om-media';
import { SAFETY_ALERT_TYPES } from '@/lib/om-media';
import { SAFETY_ICON_DATA, SAFETY_ICON_SIZE_PX } from '@/lib/om-safety-icons';
import {
  effectiveAlertLabel,
  effectiveAlertText,
  normalizeSafetyAlertMessage,
  safeAlertType,
} from '@/lib/om-safety';
import { FollowsLegendHint, useSafetyLegend } from './om-safety-legend-context';

/**
 * Compact in-cell alert chrome (borderless hanging look, same type picker + message
 * patterns as OmSafetyAlertRow). Edits the marker stored in the cell string.
 */
export function OmCellSafetyAlert({
  type,
  message,
  onChange,
  onRemove,
}: {
  type: SafetyAlertType;
  message: string;
  onChange: (patch: { type?: SafetyAlertType; message?: string }) => void;
  onRemove: () => void;
}) {
  const t = safeAlertType(type);
  const src = SAFETY_ICON_DATA[t];
  const s = SAFETY_ICON_SIZE_PX;
  const [draft, setDraft] = useState<string | null>(null);
  const legend = useSafetyLegend();
  const eff = effectiveAlertText({ type: t, message }, legend);
  const shown = draft ?? eff.message;
  const followsLegend = draft === null && (eff.labelFromLegend || eff.definitionFromLegend);

  return (
    <div
      className="flex items-start gap-1.5 px-2 py-1 my-0.5 bg-amber-50/40 text-[11px]"
      data-om-cell-alert=""
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={t}
        width={s}
        height={s}
        className="shrink-0 mt-0.5"
        style={{ width: s, height: s, display: 'block' }}
      />
      <select
        aria-label="Safety alert type"
        value={t}
        onChange={(e) => onChange({ type: e.target.value as SafetyAlertType })}
        className="shrink-0 bg-transparent font-bold tracking-wide text-[11px] border-0 focus:outline-none cursor-pointer max-w-[7.5rem]"
      >
        {SAFETY_ALERT_TYPES.map((level) => (
          <option key={level} value={level}>
            {effectiveAlertLabel(level, legend)}
          </option>
        ))}
      </select>
      <textarea
        aria-label="Safety alert text"
        value={shown}
        rows={Math.min(8, Math.max(2, shown.split('\n').length))}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          onChange({ message: next });
        }}
        onBlur={() => {
          const next = normalizeSafetyAlertMessage(draft ?? message ?? '');
          setDraft(null);
          if (next !== (message || '')) onChange({ message: next });
        }}
        className="flex-1 min-w-0 text-[11px] leading-snug px-1 py-0.5 border-0 bg-transparent focus:outline-none focus:bg-amber-50/50 resize-y"
      />
      <button type="button" className="text-red-600 text-[10px] shrink-0 px-1" onClick={onRemove}>
        Remove
      </button>
      {followsLegend ? (
        <span className="basis-full">
          <FollowsLegendHint labelOnly={!eff.definitionFromLegend} />
        </span>
      ) : null}
    </div>
  );
}
