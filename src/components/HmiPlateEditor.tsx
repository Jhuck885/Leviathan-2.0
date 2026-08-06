'use client';

import { useRef } from 'react';
import { type HmiPlate, newHmiPlateId } from '@/lib/om-media';
import { FLOWTRONEX_HMI_BLUE } from '@/lib/om-presets/hmi-touchscreen';

interface Props {
  plates: HmiPlate[];
  onChange: (next: HmiPlate[]) => void;
}

export function HmiPlateEditor({ plates, onChange }: Props) {
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  function addPlate() {
    onChange([
      ...plates,
      { id: newHmiPlateId(), title: '', description: '', dataUrl: '' },
    ]);
  }

  function update(id: string, patch: Partial<HmiPlate>) {
    onChange(plates.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function remove(id: string) {
    onChange(plates.filter((p) => p.id !== id));
  }

  function move(id: string, dir: -1 | 1) {
    const idx = plates.findIndex((p) => p.id === id);
    if (idx < 0) return;
    const j = idx + dir;
    if (j < 0 || j >= plates.length) return;
    const next = [...plates];
    const tmp = next[idx];
    next[idx] = next[j];
    next[j] = tmp;
    onChange(next);
  }

  function onFile(id: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Please select an image file.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      alert('Image is larger than 8MB. Please use a smaller file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => update(id, { dataUrl: String(reader.result || '') });
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  return (
    <div className="space-y-3 mb-3">
      <div className="rounded border border-[#00468B] bg-blue-50 px-3 py-2 text-[11px] text-[#00468B]">
        <strong>HMI plates (Section 3.5)</strong> — each plate is a blue title bar + screenshot + description.
        Match the official SECTION 3.5 HMI SCREENSHOT.pdf. Order = print order. Save Draft keeps your pack.
      </div>

      {plates.map((p, i) => (
        <div key={p.id} className="border border-gray-300 rounded overflow-hidden bg-white">
          <div
            className="px-2 py-1.5 text-white text-[11px] font-bold text-center"
            style={{ backgroundColor: FLOWTRONEX_HMI_BLUE }}
          >
            Plate {i + 1}
            {p.title ? ` — ${p.title}` : ''}
          </div>
          <div className="p-2 space-y-2">
            <div>
              <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">
                Blue title bar (exact plate title)
              </label>
              <input
                type="text"
                value={p.title}
                onChange={(e) => update(p.id, { title: e.target.value })}
                placeholder="e.g. Lockout"
                className="w-full text-[12px] font-semibold px-2 py-1.5 border border-gray-300 rounded"
              />
            </div>

            <div className="flex gap-2 items-start">
              <div className="w-[42%] shrink-0">
                {p.dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.dataUrl}
                    alt={p.title || 'HMI'}
                    className="w-full border border-gray-200 bg-black object-contain max-h-40"
                  />
                ) : (
                  <div className="w-full h-24 border border-dashed border-gray-300 rounded flex items-center justify-center text-[10px] text-gray-400 bg-gray-50">
                    No screenshot
                  </div>
                )}
                <div className="flex gap-1 mt-1">
                  <button
                    type="button"
                    onClick={() => fileRefs.current[p.id]?.click()}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded border border-gray-300 bg-white"
                  >
                    {p.dataUrl ? 'Replace image' : '+ Upload screenshot'}
                  </button>
                  {p.dataUrl && (
                    <button
                      type="button"
                      onClick={() => update(p.id, { dataUrl: '' })}
                      className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-600"
                    >
                      Clear
                    </button>
                  )}
                  <input
                    ref={(el) => {
                      fileRefs.current[p.id] = el;
                    }}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => onFile(p.id, e)}
                  />
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">
                  Description (right column)
                </label>
                <textarea
                  value={p.description}
                  onChange={(e) => update(p.id, { description: e.target.value })}
                  rows={5}
                  placeholder="Exact plate description from official PDF…"
                  className="w-full text-[11px] px-2 py-1.5 border border-gray-300 rounded resize-y"
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => move(p.id, -1)}
                  disabled={i === 0}
                  className="text-[10px] px-2 py-0.5 rounded border border-gray-300 disabled:opacity-40"
                >
                  ↑ Up
                </button>
                <button
                  type="button"
                  onClick={() => move(p.id, 1)}
                  disabled={i === plates.length - 1}
                  className="text-[10px] px-2 py-0.5 rounded border border-gray-300 disabled:opacity-40"
                >
                  ↓ Down
                </button>
              </div>
              <button
                type="button"
                onClick={() => remove(p.id)}
                className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-600"
              >
                Delete plate
              </button>
            </div>
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={addPlate}
        className="text-[11px] font-semibold px-3 py-1.5 rounded border border-[#00468B] bg-white text-[#00468B] hover:bg-blue-50"
      >
        + Add HMI Plate
      </button>
    </div>
  );
}
