'use client';

import { useEffect, useState } from 'react';
import {
  isOmAutosaveOn,
  setOmAutosaveOn,
  isMasterAutosaveLocked,
  isSupersededAutosaveLocked,
  OM_AUTOSAVE_EVENT,
} from '@/lib/om-builder-autosave';

export function OmAutosaveToggle() {
  const [on, setOn] = useState(true);
  const [masterLocked, setMasterLocked] = useState(false);

  useEffect(() => {
    setOn(isOmAutosaveOn());
    setMasterLocked(isMasterAutosaveLocked());
    const sync = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      setMasterLocked(isMasterAutosaveLocked());
      setOn(detail === true || detail === false ? detail : isOmAutosaveOn());
    };
    window.addEventListener(OM_AUTOSAVE_EVENT, sync as EventListener);
    return () => window.removeEventListener(OM_AUTOSAVE_EVENT, sync as EventListener);
  }, []);

  const locked = masterLocked;
  const shownOn = locked ? false : on;
  const tip = locked
    ? isSupersededAutosaveLocked()
      ? 'Superseded revisions are read-only'
      : 'Autosave is off on Masters — only Save Draft writes (goes live for everyone)'
    : shownOn
      ? 'AutoSave on — this browser as you type, Google Drive ~10 seconds after you pause'
      : 'AutoSave off — only Save Draft writes';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={shownOn}
      aria-disabled={locked || undefined}
      disabled={locked}
      aria-label={shownOn ? 'AutoSave on' : 'AutoSave off'}
      title={tip}
      onClick={() => {
        if (locked) return;
        setOmAutosaveOn(!shownOn);
      }}
      className={
        'group relative flex items-center gap-1.5 shrink-0 px-1 py-0.5 rounded ' +
        (locked ? 'opacity-60 cursor-not-allowed' : 'hover:bg-white/10')
      }
    >
      <span className="text-[10px] sm:text-[11px] font-semibold tracking-wide text-white/85 whitespace-nowrap">
        AutoSave
      </span>
      <span
        className={
          'relative inline-flex h-4 w-8 rounded-full transition-colors ' +
          (shownOn ? 'bg-emerald-500' : 'bg-gray-500')
        }
      >
        <span
          className={
            'absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform ' +
            (shownOn ? 'left-4' : 'left-0.5')
          }
        />
      </span>
      <span
        role="tooltip"
        data-testid="om-autosave-tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-50 mt-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-[#1C1C1C] px-2 py-1 text-[10px] font-medium text-white shadow group-hover:block group-focus-visible:block"
      >
        {tip}
      </span>
    </button>
  );
}
