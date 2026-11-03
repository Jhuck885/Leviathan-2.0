'use client';

import { useEffect, useRef, useState } from 'react';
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
import { renderPdfFirstPageThumb } from '@/lib/pdf-first-page-thumb';


const ATTACH_PDF_ENABLED = true;

interface Props {
  sectionId: string;
  media: SectionMedia;
  onChange: (next: SectionMedia) => void;
}

type PendingUpload = {
  key: string;
  fileName: string;
  byteSize: number;
  /** 0–100 while Blob upload reports progress; null = reading / session-only fallback. */
  percent: number | null;
  label: string;
};

export function SectionPdfAttach({ sectionId, media, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pending, setPending] = useState<PendingUpload | null>(null);
  /** Session-only thumbs keyed by attachment id — never written into drafts. */
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const thumbsRef = useRef<Record<string, string>>({});
  const uploadAbortRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);
  const pdfs = media.pdfs || [];
  const isPack = isPdfPackSection(sectionId);

  useEffect(() => {
    thumbsRef.current = thumbs;
  }, [thumbs]);

  // Revoke blob: object URLs on unmount so session thumbs do not leak.
  useEffect(() => {
    return () => {
      for (const u of Object.values(thumbsRef.current)) {
        if (typeof u === 'string' && u.startsWith('blob:')) {
          try { URL.revokeObjectURL(u); } catch { /* ignore */ }
        }
      }
    };
  }, []);

  function revokeThumbUrl(url: string | undefined) {
    if (url && url.startsWith('blob:')) {
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    }
  }

  function scheduleThumb(id: string, dataUrl: string) {
    void renderPdfFirstPageThumb(dataUrl).then((url) => {
      if (!url) return;
      setThumbs((prev) => {
        if (prev[id]) {
          revokeThumbUrl(url); // lost the race; drop the new one
          return prev;
        }
        return { ...prev, [id]: url };
      });
    });
  }

  function cancelUpload() {
    cancelledRef.current = true;
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    setPending(null);
    setBusy(false);
  }

  function isAbortError(err: unknown): boolean {
    if (!err) return false;
    if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') {
      return true;
    }
    if (err instanceof Error && (err.name === 'AbortError' || /aborted|AbortError/i.test(err.message))) {
      return true;
    }
    return cancelledRef.current;
  }

  async function attachOne(file: File, currentPdfs: SectionPdfAttachment[]): Promise<SectionPdfAttachment[] | null> {
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      alert('Please select a PDF file.');
      return null;
    }
    if (file.size > PDF_ATTACH_MAX_BYTES) {
      alert(
        `PDF is too large (${formatBytes(file.size)}). Max for this browser session is ${formatBytes(PDF_ATTACH_MAX_BYTES)}.\n\nFor multi‑hundred‑page books with many large packs, final assembly will run on the Windows server (disk + server merge), not in the browser.`
      );
      return null;
    }
    if (file.size > PDF_ATTACH_WARN_BYTES) {
      const ok = confirm(
        `This PDF is ${formatBytes(file.size)}. Large PDFs take longer to upload and to merge into Generate PDF.\n\nContinue?`
      );
      if (!ok) return null;
    }

    const pendingKey = newPdfId();
    cancelledRef.current = false;
    const ac = new AbortController();
    uploadAbortRef.current = ac;
    setPending({
      key: pendingKey,
      fileName: file.name,
      byteSize: file.size,
      percent: null,
      label: 'Reading PDF…',
    });

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read PDF file.'));
      reader.readAsDataURL(file);
    });
    if (cancelledRef.current || ac.signal.aborted) return null;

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
    if (cancelledRef.current || ac.signal.aborted) return null;

    setPending((p) =>
      p && p.key === pendingKey
        ? { ...p, percent: 0, label: 'Uploading…' }
        : p
    );

    // Store the PDF in Blob so Save Draft keeps a reference; on failure keep
    // session-only bytes (previous behaviour) and say so.
    let blob: SectionPdfAttachment['blob'];
    try {
      blob = await uploadPdfAndScheduleSave(file, {
        abortSignal: ac.signal,
        onUploadProgress: (ev) => {
          const pct = Math.max(0, Math.min(100, Math.round(ev.percentage)));
          setPending((p) =>
            p && p.key === pendingKey
              ? { ...p, percent: pct, label: `Uploading… ${pct}%` }
              : p
          );
        },
      });
    } catch (err) {
      if (isAbortError(err)) return null;
      if (err instanceof PdfInvalidError) {
        alert(err.message);
        return null;
      }
      // Session-only fallback — no Blob progress; keep the pending card as reading/attached.
      setPending((p) =>
        p && p.key === pendingKey
          ? { ...p, percent: null, label: 'Attached for this session…' }
          : p
      );
      alert(
        `${err instanceof Error ? err.message : 'PDF upload failed.'}\n\nThe PDF is attached for this session only; re-attach it after reload.`
      );
    }
    if (cancelledRef.current || ac.signal.aborted) return null;
    uploadAbortRef.current = null;

    const att: SectionPdfAttachment = {
      id: newPdfId(),
      fileName: file.name,
      dataUrl,
      byteSize: file.size,
      pageCount,
      ...(blob ? { blob } : {}),
    };
    scheduleThumb(att.id, dataUrl);
    return [...currentPdfs, att];
  }

  async function attachFiles(fileList: FileList | File[]) {
    if (!ATTACH_PDF_ENABLED) return;
    const files = Array.from(fileList).filter(Boolean);
    if (!files.length) return;

    setBusy(true);
    try {
      let nextPdfs = pdfs;
      let mediaBase = media;
      for (const file of files) {
        try {
          const updated = await attachOne(file, nextPdfs);
          if (!updated) continue;
          nextPdfs = updated;
          mediaBase = {
            ...mediaBase,
            images: mediaBase.images || [],
            tables: mediaBase.tables || [],
            alerts: mediaBase.alerts || [],
            pdfs: nextPdfs,
          };
          onChange(mediaBase);
        } catch (err) {
          console.error(err);
          alert(err instanceof Error ? err.message : 'Failed to attach PDF.');
        }
      }
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const list = e.target.files;
    e.target.value = '';
    if (!list?.length) return;
    void attachFiles(list);
  }

  /** Nested dragenter/leave counter so moving over children does not clear the target. */
  const dragDepth = useRef(0);

  function onDragEnter(e: React.DragEvent) {
    if (!ATTACH_PDF_ENABLED) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current += 1;
    // Always set true — do not gate on dragOver (stale closure vs nested enter/leave).
    setDragOver(true);
  }

  function onDragOver(e: React.DragEvent) {
    if (!ATTACH_PDF_ENABLED) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    setDragOver(true);
  }

  function onDragLeave(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    // relatedTarget still inside zone → nested move; keep depth, do not clear.
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  }

  function onDrop(e: React.DragEvent) {
    if (!ATTACH_PDF_ENABLED) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current = 0;
    setDragOver(false);
    const list = e.dataTransfer?.files;
    if (!list?.length) return;
    void attachFiles(list);
  }

  function remove(id: string) {
    const removed = pdfs.find((p) => p.id === id);
    void deleteUnsavedPdfBlob(removed?.blob?.pathname); // best-effort; never blocks the UI
    setThumbs((prev) => {
      if (!prev[id]) return prev;
      revokeThumbUrl(prev[id]);
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onChange({
      ...media,
      images: media.images || [],
      tables: media.tables || [],
      alerts: media.alerts || [],
      pdfs: pdfs.filter((p) => p.id !== id),
    });
  }

  return (
    <div
      data-pdf-attach-zone
      data-drag-over={dragOver ? 'true' : 'false'}
      className={`mt-2 space-y-2 rounded border border-dashed px-2 py-2 transition-colors ${
        dragOver
          ? 'border-[#1565A3] bg-[#1565A3]/10'
          : 'border-transparent'
      }`}
      onDragOver={onDragOver}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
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
        const thumb = thumbs[p.id];
        return (
          <div
            key={p.id}
            data-pdf-card
            className={`flex items-center gap-2 border rounded px-2.5 py-2 ${
              ready
                ? 'border-[#00468B]/40 bg-[#00468B]/5'
                : 'border-amber-400 bg-amber-50'
            }`}
          >
            <div
              className="h-12 w-9 shrink-0 overflow-hidden rounded border border-gray-200 bg-white flex items-center justify-center"
              aria-hidden
            >
              {thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumb} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-[9px] font-semibold text-gray-400">PDF</span>
              )}
            </div>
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

      {pending && (
        <div
          data-pdf-upload-pending
          className="flex items-center gap-2 border rounded px-2.5 py-2 border-[#00468B]/30 bg-white"
        >
          <div
            className="h-12 w-9 shrink-0 overflow-hidden rounded border border-gray-200 bg-gray-50 flex items-center justify-center"
            aria-hidden
          >
            <span className="text-[9px] font-semibold text-gray-400">PDF</span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[12px] font-semibold text-gray-800 truncate">{pending.fileName}</div>
            <div className="text-[10px] text-gray-500" data-pdf-upload-label>
              {formatBytes(pending.byteSize)} · {pending.label}
            </div>
            <div className="mt-1 h-1.5 w-full rounded bg-gray-200 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pending.percent ?? undefined} aria-label="Upload progress">
              <div
                className={`h-full rounded bg-[#00468B] transition-[width] duration-150 ${
                  pending.percent === null ? 'w-1/3 animate-pulse' : ''
                }`}
                style={pending.percent === null ? undefined : { width: `${pending.percent}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            data-pdf-upload-cancel
            onClick={cancelUpload}
            className="text-[10px] font-semibold text-[#1565A3] border border-[#1565A3]/40 px-2 py-0.5 rounded shrink-0 hover:bg-[#EEF4FA]"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 items-center">
        <button
          type="button"
          disabled={!ATTACH_PDF_ENABLED || busy}
          onClick={() => ATTACH_PDF_ENABLED && inputRef.current?.click()}
          title={
            ATTACH_PDF_ENABLED
              ? 'Attach section PDF packs (or drag and drop here)'
              : 'Paused until Windows server — assemble packs in Acrobat for now'
          }
          className={`text-[11px] font-semibold px-2.5 py-1 rounded border ${
            ATTACH_PDF_ENABLED
              ? 'border-[#00468B] bg-white text-[#00468B] hover:bg-[#00468B]/5 disabled:opacity-50'
              : 'border-gray-300 bg-gray-100 text-gray-400 cursor-not-allowed opacity-70'
          }`}
        >
          {busy ? (pending?.label || 'Reading PDF…') : '+ Attach PDF'}
        </button>
        {ATTACH_PDF_ENABLED && (
          <span
            data-pdf-drop-hint
            className={`text-[10px] ${dragOver ? 'font-semibold text-[#1565A3]' : 'text-[#4A4A4A]'}`}
          >
            {dragOver ? 'Drop PDFs to attach' : 'or drop PDFs here'}
          </span>
        )}
        {!ATTACH_PDF_ENABLED && (
          <span className="text-[10px] text-gray-400">Coming with Windows host</span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          disabled={!ATTACH_PDF_ENABLED}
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
