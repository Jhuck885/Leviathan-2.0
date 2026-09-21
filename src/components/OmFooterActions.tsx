'use client';

import { OM_CMD_BTN } from '@/lib/om-command-btn';
import { DRIVE_DRAFTS_FOLDER_URL, writerSaveStatus } from '@/lib/om-drive-status';

type Props = {
  onNewDocument: () => void;
  onPreview: () => void;
  onPdf: () => void;
  onSave: () => void;
  pdfBusy?: boolean;
  saveBusy?: boolean;
  draftStatus?: string;
};

export function OmFooterActions({
  onNewDocument,
  onPreview,
  onPdf,
  onSave,
  pdfBusy,
  saveBusy,
  draftStatus,
}: Props) {
  const status = writerSaveStatus(draftStatus);
  return (
    <>
      <button type="button" onClick={onNewDocument} className={OM_CMD_BTN}>
        New Document
      </button>
      <button type="button" onClick={onPreview} className={OM_CMD_BTN}>
        Preview
      </button>
      <button type="button" onClick={onPdf} disabled={pdfBusy} className={OM_CMD_BTN}>
        {pdfBusy ? 'PDF…' : 'Generate PDF'}
      </button>
      <button type="button" onClick={onSave} disabled={saveBusy} className={OM_CMD_BTN}>
        {saveBusy ? 'Saving…' : 'Save Draft'}
      </button>
      <a
        href={DRIVE_DRAFTS_FOLDER_URL}
        target="_blank"
        rel="noreferrer"
        className="text-[11px] font-semibold text-[#00468B] underline underline-offset-2 ml-0.5 whitespace-nowrap"
      >
        Google Drive · Drafts
      </a>
      {status ? (
        <span className="text-[11px] font-medium text-green-700 ml-0.5 max-w-[260px] truncate" title={status}>
          {status}
        </span>
      ) : null}
    </>
  );
}
