'use client';

import { useRef, useState } from 'react';
import {
  type HmiPlate,
  type SectionSafetyAlert,
  type SafetyAlertType,
  SAFETY_ALERT_TYPES,
  SAFETY_ALERT_DEFS,
  newHmiPlateId,
  newAlertId,
} from '@/lib/om-media';
import { FLOWTRONEX_HMI_BLUE } from '@/lib/om-presets/hmi-touchscreen';
import { IMAGE_UNAVAILABLE_TEXT, safeImageSrc, UPLOAD_IMAGE_UNREADABLE, uploadImageDataUrl } from '@/lib/om-image-src';
import { SAFETY_LABEL_COL_PX, effectiveAlertLabel, effectiveAlertText, safeAlertType } from '@/lib/om-safety';
import { FollowsLegendHint, useSafetyLegend } from './om-safety-legend-context';
import { safetySelectPanelStyle } from './SafetyPanelChip';
import { SAFETY_ALERT_SYMBOL_PX, z535Panel } from '@/lib/om-safety-style';
import { SAFETY_ICON_DATA } from '@/lib/om-safety-icons';

interface Props {
  plates: HmiPlate[];
  onChange: (next: HmiPlate[]) => void;
  
  hideAddButton?: boolean;
}

export function HmiPlateEditor({ plates, onChange, hideAddButton = false }: Props) {
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [alertDraftFor, setAlertDraftFor] = useState<string | null>(null);
  const [alertType, setAlertType] = useState<SafetyAlertType>('NOTE');
  const [alertMessage, setAlertMessage] = useState('');
  const legend = useSafetyLegend();

  function addPlate() {
    onChange([
      ...plates,
      { id: newHmiPlateId(), title: '', description: '', dataUrl: '', alerts: [] },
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
    reader.onload = () => {
      void uploadImageDataUrl(String(reader.result || '')).then((dataUrl) => {
        if (dataUrl) update(id, { dataUrl });
        else alert(UPLOAD_IMAGE_UNREADABLE);
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function plateAlerts(p: HmiPlate): SectionSafetyAlert[] {
    return p.alerts || [];
  }

  function updateAlert(plateId: string, alertId: string, patch: Partial<SectionSafetyAlert>) {
    onChange(
      plates.map((p) => {
        if (p.id !== plateId) return p;
        return {
          ...p,
          alerts: plateAlerts(p).map((a) => (a.id === alertId ? { ...a, ...patch } : a)),
        };
      })
    );
  }

  function removeAlert(plateId: string, alertId: string) {
    onChange(
      plates.map((p) => {
        if (p.id !== plateId) return p;
        return { ...p, alerts: plateAlerts(p).filter((a) => a.id !== alertId) };
      })
    );
  }

  function savePlateAlert(plateId: string) {
    const alert: SectionSafetyAlert = {
      id: newAlertId(),
      type: alertType,
      message: alertMessage.trim() || SAFETY_ALERT_DEFS[alertType].definition,
    };
    onChange(
      plates.map((p) => {
        if (p.id !== plateId) return p;
        return { ...p, alerts: [...plateAlerts(p), alert] };
      })
    );
    setAlertDraftFor(null);
    setAlertMessage('');
    setAlertType('NOTE');
  }

  return (
    <div className="space-y-3 mb-3">
      <div className="rounded border border-[#00468B] bg-blue-50 px-3 py-2 text-[11px] text-[#00468B]">
        <strong>HMI plates (Section 3.5)</strong> — each plate is a blue title bar + screenshot + description.
        Match the official SECTION 3.5 HMI SCREENSHOT.pdf. Order = print order. Save Draft keeps your pack.
        Use <strong>+ Add Safety Alert</strong> under a plate to keep a NOTE with that plate.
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
                {p.dataUrl && !safeImageSrc(p.dataUrl) ? (
                  <div className="w-full border border-dashed border-gray-400 bg-gray-100 text-[10px] font-bold text-gray-600 text-center py-6">
                    {IMAGE_UNAVAILABLE_TEXT}
                  </div>
                ) : p.dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={safeImageSrc(p.dataUrl)}
                    alt={p.title || 'HMI'}
                    className="w-full border border-gray-200 bg-black object-contain max-h-40"
                  />
                ) : (
                  <div className="w-full h-24 border border-dashed border-gray-300 rounded flex items-center justify-center text-[10px] text-gray-600 bg-gray-50">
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
                      className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-700"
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

            
            {plateAlerts(p).map((al) => {
              const alType = safeAlertType(al.type);
              const def = SAFETY_ALERT_DEFS[alType];
              const eff = effectiveAlertText(al, legend);
              return (
                <div key={al.id} className="border border-gray-800 rounded overflow-hidden bg-white">
                  <div className="flex items-stretch text-[11px]">
                    <div
                      className="w-10 flex items-center justify-center shrink-0 font-bold text-sm"
                      style={z535Panel(alType) ? { background: z535Panel(alType)!.bg, color: z535Panel(alType)!.fg, printColorAdjust: 'exact' } : { backgroundColor: def.iconBg, color: def.iconColor }}
                    >
                      {SAFETY_ICON_DATA[alType] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={SAFETY_ICON_DATA[alType]}
                          alt={z535Panel(alType) ? 'Safety alert symbol' : alType}
                          title={z535Panel(alType) ? 'Safety alert symbol' : undefined}
                          width={z535Panel(alType) ? SAFETY_ALERT_SYMBOL_PX.width : 18}
                          height={z535Panel(alType) ? SAFETY_ALERT_SYMBOL_PX.height : 18}
                          style={{ width: z535Panel(alType) ? SAFETY_ALERT_SYMBOL_PX.width : 18, height: z535Panel(alType) ? SAFETY_ALERT_SYMBOL_PX.height : 18, display: 'block' }}
                        />
                      ) : null}
                    </div>
                    <div
                      className="flex items-center px-2 font-bold tracking-wide border-r border-gray-300 shrink-0"
                      style={{ width: SAFETY_LABEL_COL_PX, ...(z535Panel(alType) ? { background: z535Panel(alType)!.bg, color: z535Panel(alType)!.fg, fontStyle: z535Panel(alType)!.italic ? 'italic' : 'normal', printColorAdjust: 'exact' } : {}) }}
                    >
                      <select
                        value={alType}
                        onChange={(e) =>
                          updateAlert(p.id, al.id, { type: e.target.value as SafetyAlertType })
                        }
                        className="w-full text-[11px] font-bold bg-transparent border-0 focus:outline-none cursor-pointer"
                        style={safetySelectPanelStyle(alType)}
                      >
                        {SAFETY_ALERT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {effectiveAlertLabel(t, legend)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1 p-0">
                      <textarea
                        value={eff.definitionFromLegend ? eff.message : al.message}
                        onChange={(e) => updateAlert(p.id, al.id, { message: e.target.value })}
                        rows={2}
                        className="w-full text-[11px] px-2 py-1.5 border-0 focus:outline-none focus:bg-yellow-50 resize-y"
                        placeholder="Custom safety message…"
                      />
                      {(eff.labelFromLegend || eff.definitionFromLegend) && (
                        <FollowsLegendHint labelOnly={!eff.definitionFromLegend} />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeAlert(p.id, al.id)}
                      className="text-[10px] text-red-700 px-2 border-l border-gray-200 shrink-0 hover:bg-red-50"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}

            {alertDraftFor === p.id ? (
              <div className="border border-gray-800 rounded p-2 bg-gray-50 space-y-2">
                <div className="text-[10px] font-bold uppercase text-gray-600">
                  Safety alert for this plate
                </div>
                <select
                  value={alertType}
                  onChange={(e) => setAlertType(e.target.value as SafetyAlertType)}
                  className="w-full text-xs font-bold px-2 py-1 border border-gray-300 rounded"
                >
                  {SAFETY_ALERT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {effectiveAlertLabel(t, legend)}
                    </option>
                  ))}
                </select>
                <textarea
                  value={alertMessage}
                  onChange={(e) => setAlertMessage(e.target.value)}
                  rows={2}
                  placeholder={effectiveAlertText({ type: alertType, message: SAFETY_ALERT_DEFS[alertType].definition }, legend).message}
                  className="w-full text-xs px-2 py-1.5 border border-gray-300 rounded"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => savePlateAlert(p.id)}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded bg-mci-charcoal text-white"
                  >
                    Add to plate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAlertDraftFor(null);
                      setAlertMessage('');
                    }}
                    className="text-[11px] px-2.5 py-1 rounded border border-gray-300 text-gray-600"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAlertDraftFor(p.id);
                  setAlertType('NOTE');
                  setAlertMessage('');
                }}
                className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-800 bg-white text-gray-800 hover:bg-gray-100"
              >
                + Add Safety Alert (this plate)
              </button>
            )}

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
                className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-700"
              >
                Delete plate
              </button>
            </div>
          </div>
        </div>
      ))}

      {!hideAddButton && (
        <button
          type="button"
          onClick={addPlate}
          className="text-[11px] font-semibold px-3 py-1.5 rounded border border-[#00468B] bg-white text-[#00468B] hover:bg-blue-50"
        >
          + Add HMI Plate
        </button>
      )}
    </div>
  );
}


export function appendEmptyHmiPlate(plates: HmiPlate[]): HmiPlate[] {
  return [
    ...plates,
    { id: newHmiPlateId(), title: '', description: '', dataUrl: '', alerts: [] },
  ];
}
