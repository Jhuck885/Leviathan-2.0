'use client';

import { useRef, useState, type ReactNode } from 'react';

import {
  type SectionImage,
  type SectionMedia,
  clampFigureWidth,
  compressImageToDataUrl,
  FIGURE_SIZE_PRESETS,
  FIGURE_WIDTH_MIN,
  FIGURE_WIDTH_MAX,
  withStartOnNewPage,
} from '@/lib/om-media';
import {
  figurePlacement,
  figuresOn,
  moveFigureAcrossText,
  type FigurePlacement,
} from '@/lib/om-figure-placement';
import { IMAGE_UNAVAILABLE_TEXT, safeImageSrc, UPLOAD_IMAGE_UNREADABLE, uploadImageDataUrl } from '@/lib/om-image-src';
import { stripScriptMarks } from '@/lib/om-rich-text';
import { ScriptTextInput } from './OmScriptButtons';
import { TableMenu } from './TableMenu';
import { OmPageBreakMarker } from './OmPageBreakMarker';

function FigureSizeControl({
  value,
  onChange,
}: {
  value: number;
  onChange: (pct: number) => void;
}) {
  const w = clampFigureWidth(value);
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft === null ? String(w) : draft;

  const setPct = (pct: number) => {
    setDraft(null);
    onChange(clampFigureWidth(pct));
  };

  const commit = (raw: string) => {
    const n = Number(raw);
    if (!raw.trim() || Number.isNaN(n)) {
      setDraft(null);
      return;
    }
    setDraft(null);
    const next = clampFigureWidth(n);
    if (next !== w) onChange(next);
  };

  return (
    <div>
      <div className="text-[10px] font-bold uppercase text-gray-600 mb-1">
        Image size (10% – 200%)
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {FIGURE_SIZE_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setPct(p.pct)}
            className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
              w === p.pct
                ? 'bg-[#1565A3] text-white border-[#1565A3]'
                : 'bg-white text-gray-600 border-gray-300'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 mt-1.5">
        <input
          type="range"
          min={FIGURE_WIDTH_MIN}
          max={FIGURE_WIDTH_MAX}
          step={1}
          value={w}
          onChange={(e) => setPct(Number(e.target.value))}
          aria-label="Image size"
          className="flex-1 min-w-[120px] h-1.5 accent-[#1565A3]"
        />
        <input
          type="number"
          min={FIGURE_WIDTH_MIN}
          max={FIGURE_WIDTH_MAX}
          step={1}
          value={shown}
          onFocus={(e) => {
            setDraft(String(w));
            e.target.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          aria-label="Image size (%)"
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          className="w-14 text-[11px] font-mono px-1.5 py-0.5 border border-gray-300 rounded text-right"
        />
        <span className="text-[10px] text-gray-500">%</span>
      </div>
    </div>
  );
}

type Props = {
  media: SectionMedia;
  side: FigurePlacement;
  onChange: (next: SectionMedia) => void;
  
  onlyId?: string;
  
  hideMove?: boolean;
  /** MoveButtons (block order) rendered inside the dashed card, top-left. */
  leading?: ReactNode;
};

export function SectionFigureCards({ media, side, onChange, onlyId, hideMove, leading }: Props) {
  const images = (onlyId
    ? (media.images || []).filter((img) => img.id === onlyId)
    : figuresOn(media.images, side)
  );
  const [savedId, setSavedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingId = useRef<string | null>(null);
  if (!images.length) return null;

  const afterCount = figuresOn(media.images, 'after').length;

  const move = (id: string, dir: -1 | 1) => {
    onChange({ ...media, images: moveFigureAcrossText(media.images, id, dir) });
  };

  const update = (id: string, patch: Partial<SectionImage>) => {
    onChange({
      ...media,
      images: media.images.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    });
  };

  const remove = (id: string) => {
    onChange({ ...media, images: media.images.filter((i) => i.id !== id) });
  };

  const saveFigure = (id: string) => {
    const img = media.images.find((i) => i.id === id);
    if (!img) return;
    const caption = (img.caption || '').trim();
    if (caption !== img.caption) update(id, { caption });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('mci-om-save-draft'));
    }
    setSavedId(id);
  };

  const openUpdate = (id: string) => {
    pendingId.current = id;
    fileRef.current?.click();
  };

  const onUpdateFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const id = pendingId.current;
    pendingId.current = null;
    if (!file || !id || !file.type.startsWith('image/')) return;
    setBusyId(id);
    try {
      const dataUrl = await uploadImageDataUrl(await compressImageToDataUrl(file));
      if (!dataUrl) {
        alert(UPLOAD_IMAGE_UNREADABLE);
        return;
      }
      update(id, { dataUrl });
      if (savedId === id) setSavedId(null);
    } catch {
      alert('Could not read image.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onUpdateFile}
      />
      {images.map((img, idx) => {
        const w = clampFigureWidth(img.widthPercent);
        const missing = !img.dataUrl || img.dataUrl.length < 32;
        return (
          <div key={img.id} className="border border-dashed border-gray-300 rounded p-2 bg-gray-50 space-y-2">
            {img.startOnNewPage === true ? (
              <OmPageBreakMarker onClear={() => onChange({ ...media, images: media.images.map((i) => (i.id === img.id ? withStartOnNewPage(i, false) : i)) })} />
            ) : null}
            <div className="flex items-start gap-2">
              {leading ? <div className="shrink-0 pt-0.5">{leading}</div> : null}
              {missing ? (
                <div
                  className="flex items-center justify-center border border-dashed border-amber-400 bg-amber-50 text-[10px] text-amber-800 px-2 py-4 text-center"
                  style={{ width: 100, minHeight: 64 }}
                >
                  Image missing — use Update Image
                </div>
              ) : !safeImageSrc(img.dataUrl) ? (
                <div
                  className="flex items-center justify-center border border-dashed border-gray-400 bg-gray-100 text-[10px] font-bold text-gray-600 px-2 py-4 text-center"
                  style={{ width: 100, minHeight: 64 }}
                >
                  {IMAGE_UNAVAILABLE_TEXT}
                </div>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={safeImageSrc(img.dataUrl)}
                  alt={stripScriptMarks(img.caption)}
                  className="object-contain border border-gray-200 bg-white"
                  style={{ width: `${Math.min(w, 40)}%`, maxWidth: 140, height: 'auto' }}
                />
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase text-gray-600">
                    Figure caption
                    <span className="ml-2 font-semibold text-[#1565A3] normal-case">
                      {figurePlacement(img) === 'before' ? 'Above text' : 'Below text'}
                    </span>
                  </div>
                  <div className="flex flex-col shrink-0">
                    {hideMove ? null : (
                      <>
                    <button
                      type="button"
                      title="Move up (can pass above the section text, not the heading)"
                      onClick={() => move(img.id, -1)}
                      disabled={side === 'before' && idx === 0}
                      className="text-[10px] px-2 py-0.5 text-gray-600 hover:bg-gray-200 disabled:opacity-30 rounded"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      title="Move down (can pass below the section text)"
                      onClick={() => move(img.id, 1)}
                      disabled={side === 'after' && idx === afterCount - 1}
                      className="text-[10px] px-2 py-0.5 text-gray-600 hover:bg-gray-200 disabled:opacity-30 rounded"
                    >
                      ↓
                    </button>
                      </>
                    )}
                  </div>
                </div>
                <ScriptTextInput
                  value={img.caption}
                  onChange={(caption) => {
                    if (savedId === img.id) setSavedId(null);
                    update(img.id, { caption });
                  }}
                  placeholder="e.g. Personal Protective Equipment"
                  ariaLabel="Figure caption"
                  className="flex-1 min-w-0 text-xs px-2 py-1 border border-gray-300 rounded"
                />
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  <button
                    type="button"
                    onClick={() => openUpdate(img.id)}
                    disabled={busyId === img.id}
                    className="text-[10px] font-semibold px-2.5 py-0.5 rounded border border-[#1565A3] bg-white text-[#1565A3] hover:bg-blue-50 disabled:opacity-50"
                  >
                    {busyId === img.id ? 'Updating…' : 'Update Image'}
                  </button>
                  <button
                    type="button"
                    onClick={() => saveFigure(img.id)}
                    className="text-[10px] font-semibold px-2.5 py-0.5 rounded bg-mci-charcoal text-white hover:opacity-90"
                  >
                    {savedId === img.id ? 'Saved' : 'Save'}
                  </button>
                  <TableMenu
                    label="Figure options"
                    items={[
                      {
                        kind: 'check',
                        label: 'Page break (start on a new page)',
                        checked: img.startOnNewPage === true,
                        onSelect: () =>
                          onChange({
                            ...media,
                            images: media.images.map((i) => (i.id === img.id ? withStartOnNewPage(i, i.startOnNewPage !== true) : i)),
                          }),
                      },
                    ]}
                  />
                  <button
                    type="button"
                    onClick={() => remove(img.id)}
                    className="text-[10px] text-red-700 border border-red-200 px-2 py-0.5 rounded"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
            <FigureSizeControl value={w} onChange={(pct) => update(img.id, { widthPercent: pct })} />
          </div>
        );
      })}
    </div>
  );
}
