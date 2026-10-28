'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  WET_PICKER_OPTIONS,
  getWetTemplateMeta,
  type WetTemplateId,
} from '@/lib/om-wet-templates';
import { PS_OM_TEMPLATES, getPsTemplateMeta } from '@/lib/om-ps-templates';
import { CP_OM_TEMPLATES } from '@/lib/om-cp-templates';
import { listUserTemplates, subscribeUserTemplates, type UserTemplateDivision } from '@/lib/om-user-templates';
import { masterPickerLabel } from '@/lib/om-master-picker-label';

export const MASTER_OPTION_PREFIX = 'master:';

export type MasterPickerOption = {
  masterNumber: string;
  name: string;
  division: string;
  kind: string;
  publishedOn: string;
};

function masterOptionValue(masterNumber: string): string {
  return MASTER_OPTION_PREFIX + masterNumber;
}

export function parseMasterOption(value: string): string {
  return value.startsWith(MASTER_OPTION_PREFIX) ? value.slice(MASTER_OPTION_PREFIX.length) : '';
}


function labelForDivision(projectType: string | null): string {
  switch (projectType) {
    case 'TRT':
      return 'WET System O&M Template';
    case 'PS':
      return 'Flowtronex O&M Template';
    case 'CP':
      return 'CP OMM Template';
    case 'FB':
      return 'FloBoy O&M Template';
    case 'ENG':
      return 'Engineering O&M Template';
    default:
      return 'O&M Template';
  }
}

function builtInsFor(projectType: string | null): { id: string; label: string; hint?: string }[] {
  if (projectType === 'TRT') {
    return WET_PICKER_OPTIONS.map((t) => ({
      id: t.id,
      label: t.label,
      hint: getWetTemplateMeta(t.id)?.hint,
    }));
  }
  if (projectType === 'PS' || projectType === 'FB') {
    return PS_OM_TEMPLATES.map((t) => ({ id: t.id, label: t.label, hint: t.hint }));
  }
  if (projectType === 'CP') return CP_OM_TEMPLATES.map((t) => ({ id: t.id, label: t.label, hint: t.hint }));
  if (projectType === 'ENG') {
    return [{ id: 'blank', label: 'ENG · Blank', hint: 'Cover + Section 1 only. TOC grows as you add sections.' }];
  }
  return [];
}

function userDivision(projectType: string | null): UserTemplateDivision | null {
  if (projectType === 'PS' || projectType === 'TRT' || projectType === 'CP' || projectType === 'FB' || projectType === 'ENG') {
    return projectType;
  }
  return null;
}

export function OmTemplateSelects(props: {
  projectType: string | null;
  wetTemplateId: WetTemplateId | '';
  onWetChange: (id: WetTemplateId | '') => void;
  psTemplateId: string;
  onPsChange: (id: string) => void;
  /** When set, the Masters optgroup selects this Master (Create from Master). */
  fromMaster?: string;
  /** Called when the user picks a Master (or clears it). Omit to hide the Masters group (e.g. New Working card). */
  onFromMasterChange?: (masterNumber: string, label?: string) => void;
  required?: boolean;
}) {
  const { data } = useSession();
  const email = data?.user?.email || '';
  const [tick, setTick] = useState(0);
  const [masters, setMasters] = useState<MasterPickerOption[]>([]);
  const showMasters = typeof props.onFromMasterChange === 'function';
  const div = userDivision(props.projectType);

  useEffect(() => subscribeUserTemplates(() => setTick((n) => n + 1)), []);

  useEffect(() => {
    if (!showMasters) {
      setMasters([]);
      return;
    }
    let cancelled = false;
    void fetch('/api/masters', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (cancelled || !body || !Array.isArray(body.masters)) return;
        setMasters(
          body.masters
            .map((m: Record<string, unknown>) => ({
              masterNumber: String(m.masterNumber || '').trim(),
              name: String(m.name || '').trim(),
              division: String(m.division || '').trim().toUpperCase(),
              kind: String(m.kind || 'OMM').trim().toUpperCase() || 'OMM',
              publishedOn: String(m.publishedOn || '').trim(),
            }))
            .filter((m: MasterPickerOption) => !!m.masterNumber && !!m.name)
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showMasters]);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick forces a re-read of stored user templates
  const mine = useMemo(() => (div ? listUserTemplates(email, div) : []), [email, tick, div]);

  const builtIns = builtInsFor(props.projectType);
  const divisionMasters = showMasters
    ? masters.filter((m) => m.division === props.projectType)
    : [];
  const builtInValue =
    props.projectType === 'TRT' ? String(props.wetTemplateId || '') : String(props.psTemplateId || '');
  const wetMeta =
    props.projectType === 'TRT' && builtInValue ? getWetTemplateMeta(builtInValue) : null;
  const showHiddenWet =
    !!wetMeta && !WET_PICKER_OPTIONS.some((t) => t.id === wetMeta.id) && !props.fromMaster;

  // Spec-rev3: when only one option exists total, preselect it.
  useEffect(() => {
    if (!props.projectType || props.fromMaster || builtInValue) return;
    const total = builtIns.length + (showHiddenWet ? 1 : 0) + divisionMasters.length + mine.length;
    if (total !== 1) return;
    if (divisionMasters.length === 1) {
      props.onFromMasterChange?.(divisionMasters[0].masterNumber, divisionMasters[0].name);
      return;
    }
    if (builtIns.length === 1) {
      const id = builtIns[0].id;
      if (props.projectType === 'TRT') props.onWetChange(id as WetTemplateId);
      else props.onPsChange(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot when the sole option lands
  }, [
    props.projectType,
    props.fromMaster,
    builtInValue,
    builtIns.length,
    divisionMasters.length,
    mine.length,
    showHiddenWet,
  ]);

  if (!props.projectType || !['PS', 'TRT', 'CP', 'FB', 'ENG'].includes(props.projectType)) {
    return null;
  }

  const selectValue = props.fromMaster
    ? masterOptionValue(props.fromMaster)
    : builtInValue || (props.projectType === 'CP' ? 'cp-vms-omm' : '');

  const mineHit = mine.find((t) => t.id === builtInValue);
  const psMeta = props.projectType !== 'TRT' ? getPsTemplateMeta(builtInValue || null) : null;
  const masterHit = props.fromMaster
    ? divisionMasters.find((m) => m.masterNumber === props.fromMaster)
    : null;

  const required = props.required !== false;
  const onPick = (raw: string) => {
    const masterKey = parseMasterOption(raw);
    if (masterKey) {
      const hit = divisionMasters.find((m) => m.masterNumber === masterKey);
      props.onFromMasterChange?.(masterKey, hit?.name);
      if (props.projectType === 'TRT') props.onWetChange('');
      else props.onPsChange('');
      return;
    }
    props.onFromMasterChange?.('');
    if (props.projectType === 'TRT') props.onWetChange((raw || '') as WetTemplateId | '');
    else props.onPsChange(raw || '');
  };

  const hint = masterHit
    ? `Master · published ${masterHit.publishedOn || '—'}`
    : mineHit
      ? mineHit.hint
      : props.projectType === 'TRT' && wetMeta
        ? wetMeta.hint
        : psMeta
          ? psMeta.hint
          : props.projectType === 'CP'
            ? 'Official bake is Internal VMS OMM (IFM VVB306). Pick Blank only for a new empty book.'
            : props.projectType === 'FB'
              ? 'Uses PS template — FloBoy body is the PS go-by with FloBoy branding, or pick a Master.'
              : props.projectType === 'ENG'
                ? 'Engineering O&M opens blank, or pick a Master.'
                : props.projectType === 'PS'
                  ? 'Required for PS — PS Go-By keeps Flowtronex TOC and preloaded text.'
                  : props.projectType === 'TRT'
                    ? 'Required for TRT — chooses the section structure and pre-filled standard text.'
                    : '';

  return (
    <div className="mt-3.5 max-w-lg">
      <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">
        {labelForDivision(props.projectType)}{' '}
        {required ? <span className="text-mci-red">*</span> : null}
      </label>
      <select
        value={selectValue}
        onChange={(e) => onPick(e.target.value)}
        className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red bg-white"
        aria-label={labelForDivision(props.projectType)}
      >
        <option value="">Select template…</option>
        {props.projectType === 'FB' && builtIns.length ? (
          <optgroup label="Uses PS template">
            {builtIns.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </optgroup>
        ) : (
          builtIns.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))
        )}
        {showHiddenWet && wetMeta ? <option value={wetMeta.id}>{wetMeta.label}</option> : null}
        {divisionMasters.length ? (
          <optgroup label="Masters">
            {divisionMasters.map((m) => (
              <option key={m.masterNumber} value={masterOptionValue(m.masterNumber)}>
                {masterPickerLabel(
                  { name: m.name, publishedOn: m.publishedOn, id: m.masterNumber },
                  divisionMasters.map((x) => ({
                    name: x.name,
                    publishedOn: x.publishedOn,
                    id: x.masterNumber,
                  })),
                )}
              </option>
            ))}
          </optgroup>
        ) : null}
        {mine.length ? (
          <optgroup label="My templates">
            {mine.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
      {hint ? <p className="text-[11px] text-gray-500 mt-1">{hint}</p> : null}
    </div>
  );
}
