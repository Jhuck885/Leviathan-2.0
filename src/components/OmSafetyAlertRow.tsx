'use client';

import type { ReactNode } from 'react';
import type { SectionSafetyAlert } from '@/lib/om-media';
import { SAFETY_ALERT_DEFS } from '@/lib/om-media';
import { SAFETY_ICON_DATA, SAFETY_ICON_SIZE_PX } from '@/lib/om-safety-icons';
import { normalizeSafetyAlertMessage } from '@/lib/om-safety';

export function OmSafetyAlertRow({
  alert,
  onRemove,
  leading,
}: {
  alert: SectionSafetyAlert;
  onRemove: () => void;
  leading?: ReactNode;
}) {
  const type = alert.type in SAFETY_ICON_DATA ? alert.type : 'NOTE';
  const src = SAFETY_ICON_DATA[type];
  const label = (SAFETY_ALERT_DEFS[type] || SAFETY_ALERT_DEFS.NOTE).label;
  const s = SAFETY_ICON_SIZE_PX;
  const message = normalizeSafetyAlertMessage(alert.message || '');

  return (
    <div className="border border-[#111] bg-white text-[11px] overflow-hidden">
      <div className="grid items-stretch" style={{ gridTemplateColumns: 'auto 48px 88px 1fr auto' }}>
        <div className="flex items-center px-1 border-r border-[#111]">{leading}</div>
        <div className="flex items-center justify-center border-r border-[#111] py-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={type}
            width={s}
            height={s}
            style={{ width: s, height: s, display: 'block' }}
          />
        </div>
        <div className="flex items-center border-r border-[#111] px-2 font-bold tracking-wide">
          {label}
        </div>
        <div
          className="px-2.5 py-1.5 leading-snug"
          style={{ whiteSpace: 'pre-wrap' }}
        >
          {message}
        </div>
        <div className="flex items-start p-1">
          <button type="button" className="text-red-600 text-[10px]" onClick={onRemove}>
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}
