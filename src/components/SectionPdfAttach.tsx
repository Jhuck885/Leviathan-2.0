'use client';

import { useRef, useState } from 'react';
import { packPageCount } from '@/lib/om-toc-paginate';
import {
  type SectionMedia,
  type SectionPdfAttachment,
  PDF_ATTACH_MAX_BYTES,
  PDF_ATTACH_WARN_BYTES,
  newPdfId,
  formatBytes,
  isPdfPackSection,
  pdfIsAvailable,
} from '@/lib/om-media';
import { PdfInvalidError, deleteUnsavedPdfBlob, uploadPdfAndScheduleSave } from '@/lib/pdf-blob-client';
import { useBuilderReadOnly } from './om-builder-readonly-context';


const ATTACH_PDF_ENABLED = true;

interface Props {
  sectionId: string;
  media: SectionMedia;
  onChange: (next: SectionMedia) => void;
}

export function SectionPdfAttach({ sectionId, media, onChange }: Props) {
  const builderReadOnly = useBuilderReadOnly();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pdfs = media.pdfs || [];
  const isPack = isPdfPackSection(sectionId);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    if (!ATTACH_PDF_ENABLED) return;
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      alert('Please select a PDF file.');
      return;
    }
    if (file.size > PDF_ATTACH_MAX_BYTES) {
      alert(
        `PDF is too large (${formatBytes(file.size)}). Max for this browser session is ${formatBytes(PDF_ATTACH_MAX_BYTES)}.\n\nFor multi‑hundred‑page books with many large packs, final assembly will run on the Windows server (disk + server merge), not in the browser.`
      );
      return;
    }
    if (file.size > PDF_ATTACH_WARN_BYTES) {
      const ok = confirm(
        `This PDF is ${formatBytes(file.size)}. Large PDFs take longer to upload and to merge into Generate PDF.\n\nContinue?`
      );
      if (!ok) return;
    }

    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read PDF file.'));
        reader.readAsDataURL(file);
      });

      let pageCount: number | null = null;
      try {
        const { PDFDocument } = await import('pdf-lib');
        const bytes = dataUrlToUint8Array(dataUrl);
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const n = doc.getPageCount();
        pageCount = n > 0 ? n : null;
      } catch {
        pageCount = null; // unknown: the pack shows a warning instead of counting 0
      }

      // Store the PDF in Blob so Save Draft keeps a reference; on failure keep
      // session-only bytes (previous behaviour) and say so.
      let blob: SectionPdfAttachment['blob'];
      try {
        blob = await uploadPdfAndScheduleSave(file);
      } catch (err) {
        if (err instanceof PdfInvalidError) {
          alert(err.message);
          return;
        }
        alert(
          `${err instanceof Error ? err.message : 'PDF upload failed.'}\n\nThe PDF is attached for this session only; re-attach it after reload.`
        );
      }

      const att: SectionPdfAttachment = {
        id: newPdfId(),
        fileName: file.name,
        dataUrl,
        byteSize: file.size,
        pageCount,
        ...(blob ? { blob } : {}),
      };

      onChange({
        ...media,
        images: media.images || [],
        tables: media.tables || [],
        alerts: media.alerts || [],
        pdfs: [...pdfs, att],
      });
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : 'Failed to attach PDF.');
    } finally {
      setBusy(false);
    }
  }

  function remove(id: string) {
    const removed = pdfs.find((p) => p.id === id);
    void deleteUnsavedPdfBlob(removed?.blob?.pathname); // best-effort; never blocks the UI
    onChange({
      ...media,
      images: media.images || [],
      tables: media.tables || [],
      alerts: media.alerts || [],
      pdfs: pdfs.filter((p) => p.id !== id),
    });
  }

  return (
    <div className="mt-2 space-y-2">
      {isPack && (
        <div
          className={`rounded border px-2.5 py-1.5 text-[11px] ${
            ATTACH_PDF_ENABLED
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-gray-200 bg-gray-50 text-gray-500'
          }`}
        >
          {ATTACH_PDF_ENABLED ? (
            <>
              <strong>PDF pack section.</strong> Attach vendor / drawing / appendix PDFs here.
              Merged into the final O&M after Sections 1–5 (order 6 → 11).
              Large files stay in this browser session only — re-attach after reload if you Save Draft.
            </>
          ) : (
            <>
              <strong>PDF pack attach paused.</strong> Use Acrobat for section 6–11 packs until
              the Windows server hosts one-file merge. Button stays for activation later.
            </>
          )}
        </div>
      )}

      {pdfs.map((p) => {
        const ready = pdfIsAvailable(p);
        return (
          <div
            key={p.id}
            className={`flex items-center gap-2 border rounded px-2.5 py-2 ${
              ready
                ? 'border-[#00468B]/40 bg-[#00468B]/5'
                : 'border-amber-400 bg-amber-50'
            }`}
          >
            <div className="flex-1 min-w-0">
              <div className="text-[12px] font-semibold text-gray-800 truncate">{p.fileName}</div>
              <div className="text-[10px] text-gray-500">
                {formatBytes(p.byteSize)}
                {(() => {
                  const n = packPageCount(p);
                  return n === null ? '' : ` · ${n} page${n === 1 ? '' : 's'}`;
                })()}
                {ready ? ' · ready to merge' : ' · re-attach required (not in draft storage)'}
              </div>
              {ready && packPageCount(p) === null && (
                <div className="text-[10px] font-semibold text-red-700">
                  Page count could not be read. TOC page numbers after this section may be wrong; re-attach or check this PDF.
                </div>
              )}
            </div>
            {builderReadOnly ? null : (
            <button
              type="button"
              onClick={() => remove(p.id)}
              className="text-[10px] text-red-600 border border-red-200 px-2 py-0.5 rounded shrink-0 hover:bg-red-50"
            >
              Remove
            </button>
            )}
          </div>
        );
      })}

      {builderReadOnly ? null : (
      <div className="flex flex-wrap gap-2 items-center">
        <button
          type="button"
          disabled={!ATTACH_PDF_ENABLED || busy}
          onClick={() => ATTACH_PDF_ENABLED && inputRef.current?.click()}
          title={
            ATTACH_PDF_ENABLED
              ? 'Attach a section PDF pack'
              : 'Paused until Windows server — assemble packs in Acrobat for now'
          }
          className={`text-[11px] font-semibold px-2.5 py-1 rounded border ${
            ATTACH_PDF_ENABLED
              ? 'border-[#00468B] bg-white text-[#00468B] hover:bg-[#00468B]/5 disabled:opacity-50'
              : 'border-gray-300 bg-gray-100 text-gray-400 cursor-not-allowed opacity-70'
          }`}
        >
          {busy ? 'Reading PDF…' : '+ Attach PDF'}
        </button>
        {!ATTACH_PDF_ENABLED && (
          <span className="text-[10px] text-gray-400">Coming with Windows host</span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          disabled={!ATTACH_PDF_ENABLED}
          onChange={onFile}
        />
      </div>
      )}
    </div>
  );
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const i = dataUrl.indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let n = 0; n < bin.length; n++) out[n] = bin.charCodeAt(n);
  return out;
}
