'use client';

import { useState } from 'react';
import { openOmSession } from '@/lib/om-open-session';
import { MANUAL_STATUSES, newPlaceholderDocNumber, UNNUMBERED_DIVISIONS as DIVISIONS, type ManualStatus } from '@/lib/om-unnumbered';
import { unnumberedStartChoice } from '@/lib/om-unnumbered-start';
import { isUserTemplateId } from '@/lib/om-user-templates';
import type { WetTemplateId } from '@/lib/om-wet-templates';
import { OmTemplateSelects } from './OmTemplateSelects';

/**
 * Start an O&M manual before it has a document number. It is saved under a placeholder key and
 * is not added to the register; assign the number later from the builder (Assign number).
 */
export function NewUnnumberedManual() {
  const [division, setDivision] = useState<string>('');
  const [status, setStatus] = useState<ManualStatus>('Working');
  const [wetTemplateId, setWetTemplateId] = useState<WetTemplateId | ''>('');
  const [psTemplateId, setPsTemplateId] = useState<string>('');
  const choice = unnumberedStartChoice(division, wetTemplateId, psTemplateId);
  const userPicked = isUserTemplateId(division === 'TRT' ? wetTemplateId : psTemplateId);

  const pickDivision = (next: string) => {
    setDivision(next);
    setWetTemplateId('');
    setPsTemplateId('');
  };

  const start = () => {
    if (!choice) return;
    openOmSession({
      documentNumber: newPlaceholderDocNumber(),
      ...choice,
      docType: 'OMM',
      docTypeName: 'O&M Manual',
      manualStatus: status,
    });
  };

  return (
    <div className="bg-white border border-mci-border rounded-md p-4">
      <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">No number yet</div>
      <div className="text-sm font-semibold text-mci-charcoal">O&amp;M manual without a number</div>
      <p className="text-[12px] text-gray-500 mt-1">
        Save and edit now; assign the document number later. No register entry is created.
      </p>
      <div className="flex flex-wrap items-center gap-2 mt-2">
        <select
          value={division}
          onChange={(e) => pickDivision(e.target.value)}
          aria-label="Division"
          className="text-[12px] px-2 py-1 rounded border border-gray-300"
        >
          <option value="">Select division…</option>
          {DIVISIONS.map(([code, label]) => (
            <option key={code} value={code}>{label}</option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as ManualStatus)}
          aria-label="Manual label"
          className="text-[12px] px-2 py-1 rounded border border-gray-300"
        >
          {MANUAL_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={start}
          disabled={!choice}
          className="text-[12px] font-semibold text-white bg-mci-charcoal hover:bg-mci-red px-3 py-1 rounded disabled:opacity-35"
        >
          Start
        </button>
      </div>
      {division ? (
        <OmTemplateSelects
          projectType={division}
          wetTemplateId={wetTemplateId}
          onWetChange={setWetTemplateId}
          psTemplateId={psTemplateId}
          onPsChange={setPsTemplateId}
        />
      ) : null}
      {userPicked ? (
        <p className="text-[11px] text-amber-700 mt-1">My templates open from the document number generator.</p>
      ) : null}
      <p className="text-[10px] text-gray-400 mt-1">Master / Working is a label only.</p>
    </div>
  );
}
