'use client';

import { useEffect, useState } from 'react';
import {
  isOmAutosaveOn,
  setOmAutosaveOn,
  OM_AUTOSAVE_EVENT,
} from '@/lib/om-builder-autosave';

export function OmAutosaveToggle() {
  const [on, setOn] = useState(true);

  useEffect(() => {
    setOn(isOmAutosaveOn());
    const sync = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      setOn(detail === true || detail === false ? detail : isOmAutosaveOn());
    };
    window.addEventListener(OM_AUTOSAVE_EVENT, sync as EventListener);
    return () => window.removeEventListener(OM_AUTOSAVE_EVENT, sync as EventListener);
  }, []);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={on ? 'AutoSave on' : 'AutoSave off'}
      title={
        on
          ? 'AutoSave on — this browser as you type, Google Drive ~10 seconds after you pause'
          : 'AutoSave off — only Save Draft writes'
      }
      onClick={() => setOmAutosaveOn(!on)}
      className="flex items-center gap-1.5 shrink-0 px-1 py-0.5 rounded hover:bg-white/10"
    >
      <span className="text-[10px] sm:text-[11px] font-semibold tracking-wide text-white/85 whitespace-nowrap">
        AutoSave
      </span>
      <span
        className={
          'relative inline-flex h-4 w-8 rounded-full transition-colors ' +
          (on ? 'bg-emerald-500' : 'bg-gray-500')
        }
      >
        <span
          className={
            'absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform ' +
            (on ? 'left-4' : 'left-0.5')
          }
        />
      </span>
    </button>
  );
}
