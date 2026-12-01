'use client';

import type { CSSProperties, ReactNode } from 'react';
import type { SafetyAlertType } from '@/lib/om-media';
import { SAFETY_ICON_DATA } from '@/lib/om-safety-icons';
import { SAFETY_ALERT_SYMBOL_PX, isZ535Level, z535Panel } from '@/lib/om-safety-style';

/** Mini or full signal-word panel: colour and symbol follow the type, never the typed label. */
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
  const panel = z535Panel(type);
  const src = SAFETY_ICON_DATA[type];
  const w = isZ535Level(type) ? SAFETY_ALERT_SYMBOL_PX.width : 26;
  const h = isZ535Level(type) ? SAFETY_ALERT_SYMBOL_PX.height : 26;
  const pad = compact ? '1px 6px 1px 4px' : '6px 8px 6px 4px';
  if (panel) {
    return (
      <div
        className={`inline-flex items-center gap-1 font-bold tracking-wide uppercase ${className}`}
        style={{
          background: panel.bg,
          color: panel.fg,
          fontStyle: panel.italic ? 'italic' : 'normal',
          padding: pad,
          letterSpacing: '0.03em',
          printColorAdjust: 'exact',
          WebkitPrintColorAdjust: 'exact',
          ...style,
        }}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt="Safety alert symbol"
            title="Safety alert symbol"
            width={compact ? 16 : w}
            height={compact ? 14 : h}
            style={{ width: compact ? 16 : w, height: compact ? 14 : h, display: 'block', flexShrink: 0 }}
          />
        ) : null}
        {children ?? <span>{label}</span>}
      </div>
    );
  }
  return (
    <div className={`inline-flex items-center gap-1 font-bold tracking-wide ${className}`} style={style}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={type} width={w} height={h} style={{ width: w, height: h, display: 'block' }} />
      ) : null}
      {children ?? <span>{label}</span>}
    </div>
  );
}

export function safetySelectPanelStyle(type: SafetyAlertType): CSSProperties {
  const panel = z535Panel(type);
  if (!panel) return {};
  return {
    background: panel.bg,
    color: panel.fg,
    fontStyle: panel.italic ? 'italic' : 'normal',
    fontWeight: 700,
    printColorAdjust: 'exact',
    WebkitPrintColorAdjust: 'exact',
  };
}

/** Other levels' default signal words, for a non-blocking rename warning. */
export function otherSignalWords(type: SafetyAlertType): string[] {
  const words: Record<string, string> = {
    DANGER: 'DANGER',
    WARNING: 'WARNING',
    CAUTION: 'CAUTION',
    NOTE: 'NOTICE',
  };
  return Object.entries(words)
    .filter(([key]) => key !== type)
    .map(([, w]) => w);
}
