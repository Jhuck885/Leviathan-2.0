'use client';

import type { CSSProperties, ReactNode } from 'react';
import type { SafetyAlertType } from '@/lib/om-media';
import { SAFETY_ICON_DATA, SAFETY_ICON_SIZE_PX } from '@/lib/om-safety-icons';

/** Shared editor chrome: white box, black border, original icon. No coloured fills. */
export const EDITOR_ALERT_CHIP_STYLE: CSSProperties = {
  background: '#fff',
  color: '#111',
  border: '1px solid #111',
  letterSpacing: '0.03em',
};

/** WCAG 2.2 AA focus for editor alert fields: 2px outline, offset, no coloured fill. */
export const EDITOR_ALERT_FOCUS_CLASS =
  'focus:outline-2 focus:outline-offset-2 focus:outline-[#111]';

/** Mini or full signal-word panel: icon and wording follow the type, never a coloured fill. */
export function SafetyPanelChip({
  type,
  label,
  compact = false,
  children,
  className = '',
  style,
}: {
  type: SafetyAlertType;
  label?: string;
  compact?: boolean;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const src = SAFETY_ICON_DATA[type];
  const side = compact ? 16 : SAFETY_ICON_SIZE_PX;
  const pad = compact ? '1px 6px 1px 4px' : '6px 8px 6px 4px';
  return (
    <div
      className={`inline-flex items-center gap-1 font-bold tracking-wide uppercase ${className}`}
      style={{
        ...EDITOR_ALERT_CHIP_STYLE,
        fontStyle: type === 'NOTE' ? 'italic' : 'normal',
        padding: pad,
        ...style,
      }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={type}
          title={type}
          width={side}
          height={side}
          style={{ width: side, height: side, display: 'block', flexShrink: 0 }}
        />
      ) : null}
      {children ?? <span>{label}</span>}
    </div>
  );
}

export function safetySelectPanelStyle(type: SafetyAlertType): CSSProperties {
  return {
    background: 'transparent',
    color: '#111',
    fontStyle: type === 'NOTE' ? 'italic' : 'normal',
    fontWeight: 700,
  };
}

/** Other levels' default signal words, for a non-blocking rename warning. */
export function otherSignalWords(type: SafetyAlertType): string[] {
  const words: Record<string, string> = {
    DANGER: 'DANGER',
    WARNING: 'WARNING',
    CAUTION: 'CAUTION',
    NOTE: 'NOTE',
  };
  return Object.entries(words)
    .filter(([key]) => key !== type)
    .map(([, w]) => w);
}
