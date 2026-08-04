'use client';

import { useRef, useState } from 'react';
import {
  type SectionMedia,
  type SectionPdfAttachment,
  PDF_ATTACH_MAX_BYTES,
  PDF_ATTACH_WARN_BYTES,
  newPdfId,
  formatBytes,
  isPdfPackSection,
  pdfHasPayload,
} from '@/lib/om-media';

interface Props {
  sectionId: string;
  media: SectionMedia;
  onChange: (next: SectionMedia) => void;
}

export function SectionPdfAttach({ sectionId, media, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pdfs = media.pdfs || [];
  const isPack = isPdfPackSection(sectionId);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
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
        `This PDF is ${formatBytes(file.size)}. It will stay in memory for this session and merge into Generate PDF.\n\nSave Draft will NOT keep the file body (browser storage is too small) — you will re-attach after reload.\n\nContinue?`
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

      let pageCount: number | undefined;
      try {
        const { PDFDocument } = await import('pdf-lib');
        const bytes = dataUrlToUint8Array(dataUrl);
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        pageCount = doc.getPageCount();
      } catch {
        // page count optional
      }

      const att: SectionPdfAttachment = {
        id: newPdfId(),
        fileName: file.name,
        dataUrl,
        byteSize: file.size,
        pageCount,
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
        <div className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
          <strong>PDF pack section.</strong> Attach vendor / drawing / appendix PDFs here.
          Merged into the final O&M after Sections 1–5 (order 6 → 11).
          Large files stay in this browser session only — re-attach after reload if you Save Draft.
        </div>
      )}

      {pdfs.map((p) => {
        const ready = pdfHasPayload(p);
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
                {typeof p.pageCount === 'number'
                  ? ` · ${p.pageCount} page${p.pageCount === 1 ? '' : 's'}`
                  : ''}
                {ready ? ' · ready to merge' : ' · re-attach required (not in draft storage)'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => remove(p.id)}
              className="text-[10px] text-red-600 border border-red-200 px-2 py-0.5 rounded shrink-0 hover:bg-red-50"
            >
              Remove
            </button>
          </div>
        );
      })}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="text-[11px] font-semibold px-2.5 py-1 rounded border border-[#00468B] bg-white text-[#00468B] hover:bg-[#00468B]/5 disabled:opacity-50"
        >
          {busy ? 'Reading PDF…' : '+ Attach PDF'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={onFile}
        />
      </div>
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
