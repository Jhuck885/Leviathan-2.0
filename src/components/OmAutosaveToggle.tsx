'use client';

import { useEffect, useState } from 'react';
import {
  isOmAutosaveOn,
  setOmAutosaveOn,
  isMasterAutosaveLocked,
  isOmReadOnlyRevision,
  AUTOSAVE_READ_ONLY_TITLE,
  OM_AUTOSAVE_EVENT,
} from '@/lib/om-builder-autosave';

export function OmAutosaveToggle() {
  const [on, setOn] = useState(true);
  const [masterLocked, setMasterLocked] = useState(false);
  const [readOnly, setReadOnly] = useState(false);

  useEffect(() => {
    setOn(isOmAutosaveOn());
    setMasterLocked(isMasterAutosaveLocked());
    setReadOnly(isOmReadOnlyRevision());
    const sync = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      setMasterLocked(isMasterAutosaveLocked());
      setReadOnly(isOmReadOnlyRevision());
      setOn(detail === true || detail === false ? detail : isOmAutosaveOn());
    };
    window.addEventListener(OM_AUTOSAVE_EVENT, sync as EventListener);
    return () => window.removeEventListener(OM_AUTOSAVE_EVENT, sync as EventListener);
  }, []);

  const locked = masterLocked || readOnly;
  const shownOn = locked ? false : on;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={shownOn}
      aria-disabled={locked || undefined}
      disabled={locked}
      aria-label={shownOn ? 'AutoSave on' : 'AutoSave off'}
      title={
        readOnly
          ? AUTOSAVE_READ_ONLY_TITLE
          : masterLocked
          ? 'Autosave is off on Masters — only Save Draft writes (goes live for everyone)'
          : shownOn
            ? 'AutoSave on — this browser as you type, Google Drive ~10 seconds after you pause'
            : 'AutoSave off — only Save Draft writes'
      }
      onClick={() => {
        if (locked) return;
        setOmAutosaveOn(!shownOn);
      }}
      className={
        'flex items-center gap-1.5 shrink-0 px-1 py-0.5 rounded ' +
        (readOnly ? 'opacity-50 cursor-not-allowed' : locked ? 'opacity-60 cursor-not-allowed' : 'hover:bg-white/10')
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
    </button>
  );
}
