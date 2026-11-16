'use client';

import { useContext, useState } from 'react';
import { SessionEmailContext } from '@/lib/session-email-context';
import { isOwner } from '@/lib/owner';
import { openOmSession } from '@/lib/om-open-session';
import { newPlaceholderDocNumber, UNNUMBERED_DIVISIONS as DIVISIONS } from '@/lib/om-unnumbered';
import { unnumberedStartChoice } from '@/lib/om-unnumbered-start';
import { persistUnnumberedStart } from '@/lib/om-unnumbered-launch';
import { seedRoTemplateDraft } from '@/lib/om-ro-template';
import { isUserTemplateId, postIssuedDraft } from '@/lib/om-user-templates';
import { NEW_BOOK_WET_TEMPLATE_ID, type WetTemplateId } from '@/lib/om-wet-templates';
import { OmTemplateSelects } from './OmTemplateSelects';

/**
 * Start an O&M manual before it has a document number. It is stored on the server under a
 * placeholder key as a Working draft before the builder opens, and is not added to the register;
 * assign the number later from the builder (Assign number).
 */
export function NewUnnumberedManual() {
  // Only the owner starts unnumbered manuals.
  return isOwner(useContext(SessionEmailContext)) ? <NewUnnumberedManualCard /> : null;
}

function NewUnnumberedManualCard() {
  const [division, setDivision] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wetTemplateId, setWetTemplateId] = useState<WetTemplateId | ''>('');
  const [psTemplateId, setPsTemplateId] = useState<string>('');
  const choice = unnumberedStartChoice(division, wetTemplateId, psTemplateId);
  const userPicked = isUserTemplateId(division === 'TRT' ? wetTemplateId : psTemplateId);

  const pickDivision = (next: string) => {
    setDivision(next);
    setWetTemplateId(next === 'TRT' ? NEW_BOOK_WET_TEMPLATE_ID : '');
    setPsTemplateId('');
    setError('');
  };

  const start = async () => {
    if (!choice || busy) return;
    setBusy(true);
    setError('');
    const res = await persistUnnumberedStart(choice, {
      newKey: newPlaceholderDocNumber,
      seedRo: seedRoTemplateDraft,
      post: postIssuedDraft,
    });
    if (!res.ok) {
      setBusy(false);
      setError('Not started: ' + res.error);
      return;
    }
    openOmSession(res.ctx);
  };

  return (
    <div className="bg-white border border-mci-border rounded-md p-4">
      <div className="text-[10px] font-bold uppercase tracking-wider text-gray-600 mb-1">No number yet</div>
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
        <button
          type="button"
          onClick={start}
          disabled={!choice || busy}
          className="text-[12px] font-semibold text-white bg-mci-charcoal hover:bg-mci-red px-3 py-1 rounded disabled:opacity-35"
        >
          {busy ? 'Starting…' : 'Start'}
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
      {error ? <p role="alert" className="text-[11px] text-mci-red mt-1">{error}</p> : null}
    </div>
  );
}
