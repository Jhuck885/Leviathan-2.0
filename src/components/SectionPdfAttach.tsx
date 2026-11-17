'use client';

import { useContext, useEffect, useRef, useState } from 'react';
import { packPageCount } from '@/lib/om-toc-paginate';
import {
  type SectionMedia,
  type SectionPdfAttachment,
  PDF_ATTACH_MAX_BYTES,
  PDF_ATTACH_MAX_TOTAL_BYTES,
  PDF_ATTACH_WARN_BYTES,
  newPdfId,
  formatBytes,
  isPdfPackSection,
  pdfIsAvailable,
  stampPdfNameLooksOk,
} from '@/lib/om-media';
import { PdfInvalidError, deleteUnsavedPdfBlob, uploadPdfAndScheduleSave } from '@/lib/pdf-blob-client';
import { renderPdfFileFirstPageThumb, renderPdfFirstPageThumb } from '@/lib/pdf-first-page-thumb';
import { mediaWithReconciledAttachIndex } from '@/lib/om-attach-index';
import { isOwner } from '@/lib/owner';
import { SessionEmailContext } from '@/lib/session-email-context';

const ATTACH_PDF_ENABLED = true;

const moveBtnClass =
  'text-[10px] font-semibold px-1.5 py-0.5 rounded border border-gray-300 bg-white disabled:opacity-40 disabled:cursor-not-allowed';

const cardBtnClass =
  'text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50';

interface Props {
  sectionId: string;
  media: SectionMedia;
  onChange: (next: SectionMedia) => void;
  /** Bytes of all PDFs already attached in the book (for the 100 MB total limit). */
  bookPdfBytes?: number;
}

type PendingUpload = {
  key: string;
  fileName: string;
  byteSize: number;
  /** 0–100 while Blob upload reports progress; null = reading / session-only fallback. */
  percent: number | null;
  label: string;
};

export function SectionPdfAttach({ sectionId, media, onChange, bookPdfBytes }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetIdRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pending, setPending] = useState<PendingUpload | null>(null);
  /** Session-only thumbs keyed by attachment id — never written into drafts. */
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const thumbsRef = useRef<Record<string, string>>({});
  const uploadAbortRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const pdfs = media.pdfs || [];
  const isPack = isPdfPackSection(sectionId);
  const canRemove = isOwner(useContext(SessionEmailContext));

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

  /** Thumbnail from the local file by byte ranges (no whole-file read). */
  function scheduleFileThumb(id: string, file: File) {
    void renderPdfFileFirstPageThumb(file).then((url) => {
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

  function replaceThumbFrom(id: string, source: { file: File } | { dataUrl: string }) {
    const render = 'file' in source
      ? renderPdfFileFirstPageThumb(source.file)
      : renderPdfFirstPageThumb(source.dataUrl);
    void render.then((url) => {
      if (!url) return;
      setThumbs((prev) => {
        revokeThumbUrl(prev[id]);
        return { ...prev, [id]: url };
      });
    });
  }

  function sectionPdfBytes(): number {
    return pdfs.reduce((sum, p) => sum + Math.max(0, p.byteSize || 0), 0);
  }

  function commitPdfs(nextPdfs: SectionPdfAttachment[]) {
    // Keep Attachment Index rows in sync with pdfs[] (hand rows kept; every PDF listed).
    onChange(
      mediaWithReconciledAttachIndex({
        ...media,
        images: media.images || [],
        tables: media.tables || [],
        alerts: media.alerts || [],
        pdfs: nextPdfs,
      })
    );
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

  async function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read PDF file.'));
      reader.readAsDataURL(file);
    });
  }

  async function pageCountOf(dataUrl: string): Promise<number | null> {
    try {
      const { PDFDocument } = await import('pdf-lib');
      const bytes = dataUrlToUint8Array(dataUrl);
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const n = doc.getPageCount();
      return n > 0 ? n : null;
    } catch {
      return null;
    }
  }

  /**
   * Stored upload: no browser read, unless the server could not count the pages (then count
   * them here, as before). Upload failed: keep the bytes for this session only, as before.
   */
  async function sessionBytesIfNeeded(
    file: File,
    blob: SectionPdfAttachment['blob'],
    serverPageCount: number | null
  ): Promise<{ dataUrl: string; pageCount: number | null } | null> {
    if (blob && serverPageCount !== null) return { dataUrl: '', pageCount: serverPageCount };
    const dataUrl = await readFileAsDataUrl(file);
    const pageCount = await pageCountOf(dataUrl);
    return { dataUrl: blob ? '' : dataUrl, pageCount };
  }

  async function uploadBlobFor(
    file: File,
    pendingKey: string,
    ac: AbortController,
    onPageCount: (pageCount: number | null) => void
  ): Promise<SectionPdfAttachment['blob'] | undefined> {
    setPending((p) =>
      p && p.key === pendingKey
        ? { ...p, percent: 0, label: 'Uploading…' }
        : p
    );
    try {
      return await uploadPdfAndScheduleSave(file, {
        abortSignal: ac.signal,
        onPageCount,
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
      if (isAbortError(err)) throw err;
      if (err instanceof PdfInvalidError) throw err;
      setPending((p) =>
        p && p.key === pendingKey
          ? { ...p, percent: null, label: 'Attached for this session…' }
          : p
      );
      alert(
        `${err instanceof Error ? err.message : 'PDF upload failed.'}\n\nThe PDF is attached for this session only; re-attach it after reload.`
      );
      return undefined;
    }
  }

  /** `bookBytesAfter` = every PDF in the book, counting this file in place of any it replaces. */
  function validatePdfFile(file: File, bookBytesAfter: number): boolean {
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      alert('Please select a PDF file.');
      return false;
    }
    if (file.size > PDF_ATTACH_MAX_BYTES) {
      alert(
        `PDF is too large (${mb(file.size)}). Max for one attached PDF is ${mb(PDF_ATTACH_MAX_BYTES, 0)}.\n\nGenerate PDF takes attached PDFs up to ${mb(PDF_ATTACH_MAX_BYTES, 0)} each and ${mb(PDF_ATTACH_MAX_TOTAL_BYTES, 0)} in total. Split the PDF, then attach the parts.`
      );
      return false;
    }
    if (bookBytesAfter > PDF_ATTACH_MAX_TOTAL_BYTES) {
      alert(
        `PDF is too large for this book (${mb(file.size)}). Attached PDFs would total ${mb(bookBytesAfter)}; max is ${mb(PDF_ATTACH_MAX_TOTAL_BYTES, 0)} in total.\n\nRemove or split attached PDFs, then attach again.`
      );
      return false;
    }
    if (file.size > PDF_ATTACH_WARN_BYTES) {
      const ok = confirm(
        `This PDF is ${formatBytes(file.size)}. Large PDFs take longer to upload and to merge into Generate PDF.\n\nContinue?`
      );
      if (!ok) return false;
    }
    return true;
  }

  async function attachOne(
    file: File,
    currentPdfs: SectionPdfAttachment[],
    bookBytesBefore: number
  ): Promise<SectionPdfAttachment[] | null> {
    if (!validatePdfFile(file, bookBytesBefore + file.size)) return null;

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

    // The file goes straight to storage; the server checks it and counts its pages.
    let serverPageCount: number | null = null;
    let blob: SectionPdfAttachment['blob'];
    try {
      blob = await uploadBlobFor(file, pendingKey, ac, (n) => (serverPageCount = n));
    } catch (err) {
      if (isAbortError(err)) return null;
      if (err instanceof PdfInvalidError) {
        alert(err.message);
        return null;
      }
      throw err;
    }
    if (cancelledRef.current || ac.signal.aborted) return null;
    uploadAbortRef.current = null;

    const local = await sessionBytesIfNeeded(file, blob, serverPageCount);
    if (!local || cancelledRef.current || ac.signal.aborted) return null;

    const att: SectionPdfAttachment = {
      id: newPdfId(),
      fileName: file.name,
      dataUrl: local.dataUrl,
      byteSize: file.size,
      pageCount: local.pageCount,
      ...(blob ? { blob } : {}),
    };
    if (local.dataUrl) scheduleThumb(att.id, local.dataUrl);
    else scheduleFileThumb(att.id, file);
    return [...currentPdfs, att];
  }

  async function replaceOne(id: string, file: File) {
    const idx = pdfs.findIndex((p) => p.id === id);
    if (idx < 0) return;
    if (!validatePdfFile(file, (bookPdfBytes ?? sectionPdfBytes()) - (pdfs[idx].byteSize || 0) + file.size)) return;

    const pendingKey = newPdfId();
    cancelledRef.current = false;
    const ac = new AbortController();
    uploadAbortRef.current = ac;
    setBusy(true);
    setPending({
      key: pendingKey,
      fileName: file.name,
      byteSize: file.size,
      percent: null,
      label: 'Reading PDF…',
    });

    try {
      let serverPageCount: number | null = null;
      let blob: SectionPdfAttachment['blob'];
      try {
        blob = await uploadBlobFor(file, pendingKey, ac, (n) => (serverPageCount = n));
      } catch (err) {
        if (isAbortError(err)) return;
        if (err instanceof PdfInvalidError) {
          alert(err.message);
          return;
        }
        throw err;
      }
      if (cancelledRef.current || ac.signal.aborted) return;
      uploadAbortRef.current = null;

      const local = await sessionBytesIfNeeded(file, blob, serverPageCount);
      if (!local || cancelledRef.current || ac.signal.aborted) return;
      const { dataUrl, pageCount } = local;

      const prev = pdfs[idx];
      // Drop the previous unsaved blob when the pathname changes (best-effort).
      if (prev.blob?.pathname && prev.blob.pathname !== blob?.pathname) {
        void deleteUnsavedPdfBlob(prev.blob.pathname);
      }

      const next = pdfs.slice();
      next[idx] = {
        ...prev,
        id: prev.id, // keep attachment id + position
        fileName: file.name,
        dataUrl,
        byteSize: file.size,
        pageCount,
        ...(blob ? { blob } : { blob: undefined }),
      };
      // Clear prior blob ref when session-only fallback left no blob.
      if (!blob) delete next[idx].blob;

      replaceThumbFrom(prev.id, dataUrl ? { dataUrl } : { file });
      commitPdfs(next);
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : 'Failed to replace PDF.');
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  async function attachFiles(fileList: FileList | File[]) {
    if (!ATTACH_PDF_ENABLED) return;
    const files = Array.from(fileList).filter(Boolean);
    if (!files.length) return;

    setBusy(true);
    try {
      let nextPdfs = pdfs;
      let mediaBase = media;
      let bookBytes = bookPdfBytes ?? sectionPdfBytes();
      for (const file of files) {
        try {
          const updated = await attachOne(file, nextPdfs, bookBytes);
          if (!updated) continue;
          bookBytes += file.size;
          nextPdfs = updated;
          mediaBase = mediaWithReconciledAttachIndex({
            ...mediaBase,
            images: mediaBase.images || [],
            tables: mediaBase.tables || [],
            alerts: mediaBase.alerts || [],
            pdfs: nextPdfs,
          });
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
    // Copy before clearing — FileList is live and empties when value is reset.
    const files = list && list.length ? Array.from(list) : [];
    e.target.value = '';
    if (!files.length) return;
    void attachFiles(files);
  }

  function onReplaceFile(e: React.ChangeEvent<HTMLInputElement>) {
    const list = e.target.files;
    const id = replaceTargetIdRef.current;
    // Copy before clearing — FileList is live and empties when value is reset.
    const files = list && list.length ? Array.from(list) : [];
    e.target.value = '';
    replaceTargetIdRef.current = null;
    if (!files.length || !id) return;
    void replaceOne(id, files[0]);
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

  function movePdf(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= pdfs.length) return;
    const next = pdfs.slice();
    const tmp = next[index];
    next[index] = next[j];
    next[j] = tmp;
    commitPdfs(next);
  }

  function startRename(p: SectionPdfAttachment) {
    setRenamingId(p.id);
    setRenameDraft(p.fileName);
  }

  function applyRename(id: string) {
    const name = renameDraft.trim();
    setRenamingId(null);
    if (!name) return;
    const next = pdfs.map((p) => (p.id === id ? { ...p, fileName: name } : p));
    commitPdfs(next);
  }

  function remove(id: string) {
    if (!canRemove) return;
    const removed = pdfs.find((p) => p.id === id);
    if (!removed) return;
    if (!confirm(`Remove "${removed.fileName}" from this section?`)) return;
    void deleteUnsavedPdfBlob(removed?.blob?.pathname); // best-effort; never blocks the UI
    setThumbs((prev) => {
      if (!prev[id]) return prev;
      revokeThumbUrl(prev[id]);
      const next = { ...prev };
      delete next[id];
      return next;
    });
    commitPdfs(pdfs.filter((p) => p.id !== id));
  }

  function startReplace(id: string) {
    replaceTargetIdRef.current = id;
    replaceInputRef.current?.click();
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
              Generate PDF publishes one file with these pages inline after this section (order 6 → 11).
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

      {pdfs.map((p, index) => {
        const ready = pdfIsAvailable(p);
        const thumb = thumbs[p.id];
        const stampOk = stampPdfNameLooksOk(p.fileName);
        const renaming = renamingId === p.id;
        return (
          <div
            key={p.id}
            data-pdf-card
            data-pdf-id={p.id}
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
                <span className="text-[9px] font-semibold text-gray-600">PDF</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              {renaming ? (
                <form
                  className="flex items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    applyRename(p.id);
                  }}
                >
                  <input
                    data-pdf-rename-input
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => applyRename(p.id)}
                    className="w-full text-[12px] font-semibold text-gray-800 border border-[#1565A3] rounded px-1.5 py-0.5"
                  />
                </form>
              ) : (
                <div className="text-[12px] font-semibold text-gray-800 truncate" data-pdf-name>
                  {p.fileName}
                </div>
              )}
              <div className="text-[10px] text-gray-500">
                {formatBytes(p.byteSize)}
                {(() => {
                  const n = packPageCount(p);
                  return n === null ? '' : ` · ${n} page${n === 1 ? '' : 's'}`;
                })()}
                {ready ? ' · attached' : ' · re-attach required (not in draft storage)'}
              </div>
              {ready && packPageCount(p) === null && (
                <div className="text-[10px] font-semibold text-red-700">
                  Page count could not be read. Published page numbers after this section may be wrong; re-attach or check this PDF.
                </div>
              )}
              {!stampOk && (
                <div data-pdf-stamp-warn className="text-[10px] text-amber-800 bg-amber-50">
                  {"Filename doesn't match Manufacturer-PartNumber-Description.pdf. You can still attach it."}
                </div>
              )}
            </div>
            <span className="inline-flex items-center gap-0.5 shrink-0" data-pdf-move>
              <button
                type="button"
                title="Move up"
                disabled={index <= 0 || busy}
                onClick={() => movePdf(index, -1)}
                className={moveBtnClass}
                data-pdf-move-up
              >
                ↑
              </button>
              <button
                type="button"
                title="Move down"
                disabled={index >= pdfs.length - 1 || busy}
                onClick={() => movePdf(index, 1)}
                className={moveBtnClass}
                data-pdf-move-down
              >
                ↓
              </button>
            </span>
            <button
              type="button"
              disabled={busy || renaming}
              onClick={() => startRename(p)}
              className={cardBtnClass}
              data-pdf-rename
            >
              Rename
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => startReplace(p.id)}
              className={cardBtnClass}
              data-pdf-replace
            >
              Replace
            </button>
            {canRemove && (
              <button
                type="button"
                disabled={busy}
                onClick={() => remove(p.id)}
                data-pdf-remove
                className="text-[10px] text-red-700 border border-red-200 px-2 py-0.5 rounded shrink-0 hover:bg-red-50 disabled:opacity-50 disabled:pointer-events-none"
              >
                Remove
              </button>
            )}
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
            <span className="text-[9px] font-semibold text-gray-600">PDF</span>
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
          <span className="text-[10px] text-gray-600">Coming with Windows host</span>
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
        <input
          ref={replaceInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          data-pdf-replace-input
          disabled={!ATTACH_PDF_ENABLED}
          onChange={onReplaceFile}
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

/** Decimal megabytes, matching the server's publish-limit messages. */
function mb(bytes: number, digits = 1): string {
  return `${(bytes / 1_000_000).toFixed(digits)} MB`;
}
