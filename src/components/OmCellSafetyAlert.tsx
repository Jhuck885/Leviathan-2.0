'use client';

import { useState } from 'react';
import type { SafetyAlertType } from '@/lib/om-media';
import { SAFETY_ALERT_TYPES } from '@/lib/om-media';
import {
  effectiveAlertLabel,
  effectiveAlertText,
  normalizeSafetyAlertMessage,
  safeAlertType,
} from '@/lib/om-safety';
import { FollowsLegendHint, useSafetyLegend } from './om-safety-legend-context';
import { EDITOR_ALERT_FOCUS_CLASS, SafetyPanelChip, safetySelectPanelStyle } from './SafetyPanelChip';

/**
 * Compact in-cell alert chrome (panel chip + type picker + message),
 * same type picker + message patterns as OmSafetyAlertRow. Edits the marker stored in the cell string.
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
  const [draft, setDraft] = useState<string | null>(null);
  const legend = useSafetyLegend();
  const eff = effectiveAlertText({ type: t, message }, legend);
  const shown = draft ?? eff.message;
  const followsLegend = draft === null && (eff.labelFromLegend || eff.definitionFromLegend);

  return (
    <div
      className="flex flex-wrap items-start gap-1.5 px-2 py-1 my-0.5 border border-[#111] bg-white text-[11px]"
      data-om-cell-alert=""
    >
      <SafetyPanelChip type={t} label={eff.label} compact className="shrink-0 mt-0.5">
        <select
          aria-label="Safety alert type"
          value={t}
          onChange={(e) => onChange({ type: e.target.value as SafetyAlertType })}
          className="shrink-0 bg-transparent font-bold tracking-wide text-[11px] border-0 focus:outline-none cursor-pointer max-w-[7.5rem]"
          style={safetySelectPanelStyle(t)}
        >
          {SAFETY_ALERT_TYPES.map((level) => (
            <option key={level} value={level}>
              {effectiveAlertLabel(level, legend)}
            </option>
          ))}
        </select>
      </SafetyPanelChip>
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
        className={`flex-1 min-w-[10rem] text-[11px] leading-snug px-1 py-0.5 border-0 bg-transparent resize-y ${EDITOR_ALERT_FOCUS_CLASS}`}
      />
      <button type="button" className="text-red-700 text-[10px] shrink-0 px-1" onClick={onRemove}>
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
