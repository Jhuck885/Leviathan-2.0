'use client';

import { useEffect, useRef, useState } from 'react';

/** Success toast, bottom centre. Stays 6 s, longer while hovered or focused; × closes it. */
export function Toast({ message, onClose, ms = 6000 }: { message: string; onClose: () => void; ms?: number }) {
  const [held, setHeld] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (held) return;
    const t = window.setTimeout(() => closeRef.current(), ms);
    return () => window.clearTimeout(t);
  }, [held, ms]);

  return (
    <div className="fixed inset-x-0 bottom-4 z-[90] flex justify-center px-4 pointer-events-none">
      <div
        role="status"
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
        className="pointer-events-auto flex w-full max-w-[360px] items-start gap-2 rounded border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-[13px] text-[#166534] shadow-md"
      >
        <span aria-hidden="true">✓</span>
        <span className="flex-1">{message}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close notice"
          className="-my-0.5 h-6 w-6 shrink-0 rounded text-[#166534] hover:bg-[#DCFCE7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3]"
        >
          ×
        </button>
      </div>
    </div>
  );
}
