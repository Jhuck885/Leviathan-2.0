'use client';

import { useState, type ReactNode } from 'react';
import type { SafetyAlertType, SectionSafetyAlert } from '@/lib/om-media';
import { SAFETY_ALERT_TYPES } from '@/lib/om-media';
import { SAFETY_ICON_DATA } from '@/lib/om-safety-icons';
import { SAFETY_ALERT_SYMBOL_PX, z535Panel } from '@/lib/om-safety-style';
import { safetySelectPanelStyle } from './SafetyPanelChip';
import { SAFETY_LABEL_COL_PX, effectiveAlertLabel, effectiveAlertText, normalizeSafetyAlertMessage, safeAlertType } from '@/lib/om-safety';
import { FollowsLegendHint, useSafetyLegend } from './om-safety-legend-context';

export function OmSafetyAlertRow({
  alert,
  onRemove,
  onChange,
  leading,
}: {
  alert: SectionSafetyAlert;
  onRemove: () => void;
  onChange?: (patch: Partial<Pick<SectionSafetyAlert, 'type' | 'message'>>) => void;
  leading?: ReactNode;
}) {
  const type = safeAlertType(alert.type);
  const panel = z535Panel(type);
  const src = SAFETY_ICON_DATA[type];
  const [draft, setDraft] = useState<string | null>(null);
  const legend = useSafetyLegend();
  // Show what prints: the legend's label, and its definition while the stored text is the stock one.
  const eff = effectiveAlertText({ type, message: alert.message }, legend);
  const message = draft ?? eff.message;
  const followsLegend = draft === null && (eff.labelFromLegend || eff.definitionFromLegend);

  return (
    <div className="border border-[#111] bg-white text-[11px] overflow-hidden">
      <div className="grid items-stretch" style={{ gridTemplateColumns: panel ? `auto 48px ${SAFETY_LABEL_COL_PX}px 1fr auto` : `auto 48px ${SAFETY_LABEL_COL_PX}px 1fr auto` }}>
        <div className="flex items-center px-1 border-r border-[#111]">{leading}</div>
        <div
          className="flex items-center justify-center py-1.5"
          style={panel ? { background: panel.bg, color: panel.fg, printColorAdjust: 'exact' } : { borderRight: '1px solid #111' }}
        >
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={panel ? 'Safety alert symbol' : type}
              title={panel ? 'Safety alert symbol' : undefined}
              width={panel ? SAFETY_ALERT_SYMBOL_PX.width : 26}
              height={panel ? SAFETY_ALERT_SYMBOL_PX.height : 26}
              style={{ width: panel ? SAFETY_ALERT_SYMBOL_PX.width : 26, height: panel ? SAFETY_ALERT_SYMBOL_PX.height : 26, display: 'block' }}
            />
          ) : null}
        </div>
        <div
          className="flex items-center border-r border-[#111] px-1"
          style={panel ? { background: panel.bg, color: panel.fg, fontStyle: panel.italic ? 'italic' : 'normal', printColorAdjust: 'exact' } : undefined}
        >
          <select
            aria-label="Safety alert type"
            value={type}
            onChange={(e) => onChange?.({ type: e.target.value as SafetyAlertType })}
            className="w-full bg-transparent font-bold tracking-wide text-[11px] border-0 focus:outline-none cursor-pointer"
            style={safetySelectPanelStyle(type)}
          >
            {SAFETY_ALERT_TYPES.map((t) => (
              <option key={t} value={t}>
                {effectiveAlertLabel(t, legend)}
              </option>
            ))}
          </select>
        </div>
        <textarea
          aria-label="Safety alert text"
          value={message}
          rows={Math.min(18, Math.max(3, message.split('\n').length))}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            onChange?.({ message: next });
          }}
          onBlur={() => {
            const next = normalizeSafetyAlertMessage(draft ?? alert.message ?? '');
            setDraft(null);
            if (next !== (alert.message || '')) onChange?.({ message: next });
          }}
          className="w-full text-[11px] leading-snug px-2.5 py-1.5 border-0 bg-transparent focus:outline-none focus:bg-amber-50/50 resize-y"
        />
        <div className="flex items-start p-1">
          <button type="button" className="text-red-700 text-[10px]" onClick={onRemove}>
            Remove
          </button>
        </div>
      </div>
      {followsLegend && <FollowsLegendHint labelOnly={!eff.definitionFromLegend} />}
    </div>
  );
}