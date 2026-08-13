'use client';

import { useEffect, useState, useCallback } from 'react';
import type {
  ProjectTypeCode,
  DocumentCategory,
  RevisionType,
  DocumentRegisterEntry,
} from '@/domain/types';
import {
  PROJECT_TYPES,
  getProjectType,
} from '@/domain/config/project-types';
import {
  DISCIPLINE_NAMES,
  ENGINEERING_TYPES,
  PROCEDURE_TYPES,
  OM_DOC_TYPES,
  IFR_REVISIONS,
  IFA_REVISIONS,
} from '@/domain/config/taxonomies';
import {
  buildDocumentNumber,
  buildBaseKey,
  getRevisionLabel,
  formatRevisionTag,
} from '@/domain/document-number';
import {
  listRegister,
  addToRegister,
  removeFromRegister,
  clearRegister,
} from '@/lib/register-api';
import { WetOmTemplateSelect } from './WetOmTemplateSelect';
import { PsOmTemplateSelect } from './PsOmTemplateSelect';
import {
  type WetTemplateId,
  isWetTemplateId,
} from '@/lib/om-wet-templates';
import {
  type PsTemplateId,
  isPsTemplateId,
} from '@/lib/om-ps-templates';

const EM = '\u2013';

export function DocumentNumberGenerator() {
  const [projectType, setProjectType] = useState<ProjectTypeCode | null>(null);
  const [projectNumber, setProjectNumber] = useState('');
  const [client, setClient] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<DocumentCategory | null>(null);
  const [discipline, setDiscipline] = useState('');
  const [docType, setDocType] = useState('');
  const [revision, setRevision] = useState<string | null>(null);
  const [revisionType, setRevisionType] = useState<RevisionType | null>(null);
  const [wetTemplateId, setWetTemplateId] = useState<WetTemplateId | ''>('');
  const [psTemplateId, setPsTemplateId] = useState<PsTemplateId | ''>('');
  const [register, setRegister] = useState<DocumentRegisterEntry[]>([]);
  const [copyToast, setCopyToast] = useState(false);
  const [registerNote, setRegisterNote] = useState('');

  const loadRegister = useCallback(async () => {
    try {
      const list = await listRegister();
      setRegister(list);
      setRegisterNote('');
    } catch (err) {
      console.error(err);
      setRegister([]);
      setRegisterNote(err instanceof Error ? err.message : 'Could not load register');
    }
  }, []);

  useEffect(() => {
    loadRegister();
  }, [loadRegister]);

  const currentDocType =
    category === 'eng'
      ? docType
      : category === 'proc'
        ? docType
        : category === 'om'
          ? docType
          : '';

  const docTypeName = (() => {
    if (category === 'eng' && discipline) {
      const found = (ENGINEERING_TYPES[discipline] || []).find(([c]) => c === docType);
      return found ? found[1] : docType;
    }
    if (category === 'proc') {
      const found = PROCEDURE_TYPES.find(([c]) => c === docType);
      return found ? found[1] : docType;
    }
    if (category === 'om') {
      const found = OM_DOC_TYPES.find(([c]) => c === docType);
      return found ? found[1] : docType;
    }
    return '';
  })();

  const fullNumber =
    projectType && projectNumber && currentDocType && revision
      ? buildDocumentNumber({
          projectType,
          projectNumber,
          client,
          description,
          category: category!,
          docType: currentDocType,
          revision,
          revisionType: revisionType!,
        })
      : null;

  const needsWetTemplate = projectType === 'TRT' && category === 'om';
  const needsPsTemplate = projectType === 'PS' && category === 'om';
  const wetTemplateReady = !needsWetTemplate || isWetTemplateId(wetTemplateId);
  const psTemplateReady = !needsPsTemplate || isPsTemplateId(psTemplateId);
  const canAdd = !!fullNumber;
  const canOpenOm = !!fullNumber && category === 'om' && wetTemplateReady && psTemplateReady;

  function selectProject(code: ProjectTypeCode) {
    setProjectType(code);
    setCategory(null);
    setDiscipline('');
    setDocType('');
    setRevision(null);
    setRevisionType(null);
    setWetTemplateId('');
    setPsTemplateId('');
  }

  function selectCategory(cat: DocumentCategory) {
    setCategory(cat);
    setDiscipline('');
    setDocType('');
    if (cat !== 'om') {
      setWetTemplateId('');
      setPsTemplateId('');
    }
  }

  function selectRev(rev: string, type: RevisionType) {
    setRevision(rev);
    setRevisionType(type);
  }

  async function handleAddToRegister() {
    if (!fullNumber || !projectType || !category || !revision || !revisionType) return;

    const baseKey = buildBaseKey(projectType, projectNumber, currentDocType);
    if (!baseKey) return;

    try {
      await addToRegister({
        documentNumber: fullNumber,
        baseKey,
        projectType,
        projectTypeName: getProjectType(projectType).name,
        projectNumber: projectNumber.trim(),
        client: client.trim(),
        description: description.trim(),
        category,
        docType: currentDocType,
        docTypeName,
        revision,
        revisionType,
        revisionLabel: getRevisionLabel(revision),
        status: 'Current',
        supersededBy: null,
      });
      await loadRegister();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to add');
    }
  }

  function openOMBuilder() {
    if (!fullNumber || category !== 'om') return;
    if (projectType === 'TRT' && !isWetTemplateId(wetTemplateId)) {
      alert('Select a WET System O&M Template before opening the builder.');
      return;
    }
    if (projectType === 'PS' && !isPsTemplateId(psTemplateId)) {
      alert('Select a Flowtronex System O&M Template before opening the builder.');
      return;
    }
    const ctx: Record<string, string> = {
      documentNumber: fullNumber,
      projectType: projectType!,
      projectNumber: projectNumber.trim(),
      client: client.trim(),
      description: description.trim(),
      docType: currentDocType,
      docTypeName,
      revision: revision!,
      revisionLabel: getRevisionLabel(revision!),
    };
    if (isWetTemplateId(wetTemplateId)) {
      ctx.wetTemplateId = wetTemplateId;
    }
    if (isPsTemplateId(psTemplateId)) {
      ctx.psTemplateId = psTemplateId;
    }
    localStorage.setItem('mci_om_context', JSON.stringify(ctx));
    window.location.href = '/om-builder';
  }

  function openOMFromRegister(entry: DocumentRegisterEntry) {
    if (entry.category !== 'om' || entry.status !== 'Current') return;
    const ctx: Record<string, string> = {
      documentNumber: entry.documentNumber,
      projectType: entry.projectType,
      projectNumber: entry.projectNumber,
      client: entry.client,
      description: entry.description,
      docType: entry.docType,
      docTypeName: entry.docTypeName,
      revision: entry.revision,
      revisionLabel: entry.revisionLabel,
    };
    // Register rows do not store template ids yet — builder defaults apply
    localStorage.setItem('mci_om_context', JSON.stringify(ctx));
    window.location.href = '/om-builder';
  }

  async function removeEntry(id: string) {
    try {
      await removeFromRegister(id);
      await loadRegister();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to remove');
    }
  }

  async function clearAll() {
    if (!confirm('Clear all documents from the shared register?')) return;
    try {
      await clearRegister();
      await loadRegister();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to clear');
    }
  }

  function copyNum() {
    if (!fullNumber) return;
    navigator.clipboard.writeText(fullNumber).then(() => {
      setCopyToast(true);
      setTimeout(() => setCopyToast(false), 1800);
    });
  }

  function resetForm() {
    setProjectType(null);
    setProjectNumber('');
    setClient('');
    setDescription('');
    setCategory(null);
    setDiscipline('');
    setDocType('');
    setRevision(null);
    setRevisionType(null);
    setWetTemplateId('');
    setPsTemplateId('');
  }

  function exportCSV() {
    if (!register.length) return;
    const headers = [
      'Document Number',
      'Status',
      'Project Type',
      'Project Number',
      'Client',
      'Description',
      'Category',
      'Doc Type',
      'Revision',
      'Created By',
      'Created',
    ];
    const rows = register.map((r) => [
      r.documentNumber,
      r.status,
      r.projectType,
      r.projectNumber,
      r.client,
      r.description,
      { eng: 'Engineering', proc: 'Procedure', om: 'O&M' }[r.category] || r.category,
      `${r.docType} - ${r.docTypeName}`,
      formatRevisionTag(r.revision),
      r.createdBy || '',
      r.createdAt,
    ]);
    let csv = headers.join(',') + '\n';
    rows.forEach((row) => {
      csv += row.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(',') + '\n';
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MCI_Document_Register.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const formatParts = [
    { label: 'MCI', value: 'MCI', filled: true },
    { label: 'TYPE', value: projectType, filled: !!projectType },
    { label: 'PROJ NO.', value: projectNumber || null, filled: !!projectNumber },
    { label: 'CLIENT', value: client || null, filled: !!client },
    { label: 'DESCRIPTION', value: description || null, filled: !!description },
    { label: 'DOC TYPE', value: currentDocType || null, filled: !!currentDocType },
    {
      label: 'REVISION',
      value: revision ? formatRevisionTag(revision) : null,
      filled: !!revision,
    },
  ];

  return (
    <div className="bg-[#f5f5f5]">
      <header className="bg-mci-charcoal">
        <div className="flex items-center px-4 py-2.5 border-b-[3px] border-mci-red">
          <span className="text-white text-sm font-medium">Document Number Generator</span>
        </div>

        <div className="bg-mci-red flex items-stretch min-h-[34px]">
          <div className="text-[10px] font-bold text-white/70 tracking-widest uppercase px-3.5 flex items-center border-r border-white/20 shrink-0">
            Format
          </div>
          <div className="font-mono text-xs text-white font-semibold px-3.5 flex items-center flex-1 overflow-hidden whitespace-nowrap">
            {formatParts.map((p, i) => (
              <span key={p.label}>
                {i > 0 && (
                  <span className="text-white/40 mx-0.5">{i === 2 ? '-' : EM}</span>
                )}
                {p.filled ? (
                  <span className="text-white font-bold">{p.value}</span>
                ) : (
                  <span className="text-white/30 italic">[{p.label}]</span>
                )}
              </span>
            ))}
          </div>
          <div className="text-[10px] text-white/40 px-3.5 flex items-center border-l border-white/20 shrink-0">
            {client || description
              ? `${client}${client && description ? ' · ' : ''}${description}`
              : 'No client or project entered'}
          </div>
        </div>
      </header>

      <div className="max-w-[980px] mx-auto p-3.5 space-y-3">
        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">1</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Select Project Type</h2>
          </div>
          <div className="grid grid-cols-4 gap-2.5">
            {PROJECT_TYPES.map((pt) => (
              <button
                key={pt.code}
                type="button"
                onClick={() => selectProject(pt.code)}
                className={`flex flex-col items-center justify-center py-3.5 px-2 rounded-md border-2 cursor-pointer transition-all ${
                  projectType === pt.code
                    ? 'border-mci-red bg-mci-red-light'
                    : 'border-mci-border bg-gray-50 hover:border-mci-red'
                }`}
              >
                <span className={`font-mono text-lg font-bold ${projectType === pt.code ? 'text-mci-red' : 'text-mci-charcoal'}`}>
                  {pt.code}
                </span>
                <span className={`text-[11px] font-medium ${projectType === pt.code ? 'text-mci-red-dark' : 'text-gray-500'}`}>
                  {pt.name}
                </span>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-gray-500 mt-3">
            <strong>PS</strong> → Flowtronex O&M (pick system template) · <strong>TRT</strong> → WET (pick system template) ·{' '}
            <strong>FB</strong> → FloBoy · <strong>CP</strong> → MCI
          </p>
        </div>

        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">2</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Enter Project Number</h2>
          </div>
          <div className="max-w-xs">
            <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Project Number</label>
            <input
              type="text"
              value={projectNumber}
              onChange={(e) => setProjectNumber(e.target.value)}
              placeholder="e.g. 0000502"
              maxLength={15}
              disabled={!projectType}
              className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] disabled:bg-gray-100 disabled:text-gray-400 focus:outline-none focus:border-mci-red"
            />
          </div>
        </div>

        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">3</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Client & Project Description</h2>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Client Name</label>
              <input
                type="text"
                value={client}
                onChange={(e) => setClient(e.target.value)}
                placeholder="e.g. Childress Hall GC"
                className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Project Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. RO Water Treatment System"
                className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red"
              />
            </div>
          </div>
        </div>

        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">4</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Select Document Category & Type</h2>
          </div>

          <div className="flex gap-1.5 mb-3.5 flex-wrap">
            {(['eng', 'proc', 'om'] as DocumentCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                disabled={!projectType}
                onClick={() => selectCategory(cat)}
                className={`text-xs font-semibold px-4 py-1.5 rounded border-[1.5px] uppercase tracking-wide transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
                  category === cat
                    ? 'bg-mci-red text-white border-mci-red'
                    : 'bg-white text-gray-500 border-mci-border hover:border-mci-red hover:text-mci-red'
                }`}
              >
                {cat === 'eng' ? 'Engineering' : cat === 'proc' ? 'Procedure' : 'O&M'}
              </button>
            ))}
          </div>

          {category === 'eng' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Discipline</label>
                <select
                  value={discipline}
                  onChange={(e) => {
                    setDiscipline(e.target.value);
                    setDocType('');
                  }}
                  className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red"
                >
                  <option value="">Select discipline…</option>
                  {Object.entries(DISCIPLINE_NAMES).map(([k, v]) => (
                    <option key={k} value={k}>{k} – {v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Document Type</label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  disabled={!discipline}
                  className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] disabled:bg-gray-100 focus:outline-none focus:border-mci-red"
                >
                  <option value="">{discipline ? 'Select type…' : 'Select discipline first…'}</option>
                  {(ENGINEERING_TYPES[discipline] || []).map(([c, n]) => (
                    <option key={c} value={c}>{c} – {n}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {category === 'proc' && (
            <div className="max-w-md">
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Procedure Type</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red"
              >
                <option value="">Select type…</option>
                {PROCEDURE_TYPES.map(([c, n]) => (
                  <option key={c} value={c}>{c} – {n}</option>
                ))}
              </select>
            </div>
          )}

          {category === 'om' && (
            <div className="max-w-lg">
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">O&M Document Type</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full text-sm px-2.5 py-2 rounded border border-mci-border h-[38px] focus:outline-none focus:border-mci-red"
              >
                <option value="">Select type…</option>
                {OM_DOC_TYPES.map(([c, n]) => (
                  <option key={c} value={c}>{c} – {n}</option>
                ))}
              </select>

              {projectType === 'PS' && (
                <PsOmTemplateSelect
                  value={psTemplateId}
                  onChange={setPsTemplateId}
                  required
                />
              )}

              {projectType === 'TRT' && (
                <WetOmTemplateSelect
                  value={wetTemplateId}
                  onChange={setWetTemplateId}
                  required
                />
              )}
            </div>
          )}
        </div>

        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">5</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Select Revision</h2>
          </div>

          <div className="mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-blue-50 text-blue-700">Issued for Review</span>
          </div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {IFR_REVISIONS.map((r) => (
              <button
                key={r}
                type="button"
                disabled={!projectType}
                onClick={() => selectRev(r, 'review')}
                className={`font-mono text-sm font-bold px-4 py-1.5 rounded border-[1.5px] transition-all disabled:opacity-30 ${
                  revision === r ? 'bg-blue-50 text-blue-700 border-blue-600 border-2' : 'bg-white text-gray-500 border-mci-border hover:border-mci-red'
                }`}
              >
                {formatRevisionTag(r)}
              </button>
            ))}
          </div>

          <div className="h-px bg-gray-100 my-2.5" />

          <div className="mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-green-50 text-green-700">Issued for Approval / Construction</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {IFA_REVISIONS.map((r) => (
              <button
                key={r}
                type="button"
                disabled={!projectType}
                onClick={() => selectRev(r, 'approval')}
                className={`font-mono text-sm font-bold px-4 py-1.5 rounded border-[1.5px] transition-all disabled:opacity-30 ${
                  revision === r ? 'bg-green-50 text-green-700 border-green-600 border-2' : 'bg-white text-gray-500 border-mci-border hover:border-mci-red'
                }`}
              >
                {formatRevisionTag(r)}
              </button>
            ))}
          </div>

          {revision && (
            <div className="mt-2.5 text-xs p-1.5 bg-gray-50 rounded border-l-[3px] border-mci-red text-gray-600">
              <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded ${revisionType === 'review' ? 'bg-blue-50 text-blue-700' : 'bg-green-50 text-green-700'}`}>
                {formatRevisionTag(revision)}
              </span>
              &nbsp;&nbsp;{getRevisionLabel(revision)}
            </div>
          )}
        </div>

        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3.5 pb-2.5 border-b border-gray-100">
            <div className="w-[22px] h-[22px] rounded-full bg-mci-red text-white text-[11px] font-bold flex items-center justify-center shrink-0">6</div>
            <h2 className="text-xs font-bold text-mci-charcoal uppercase tracking-wider">Generated Document Number</h2>
          </div>

          <div className="bg-mci-charcoal rounded-md px-5 py-4 mb-3 flex items-center justify-between relative overflow-hidden">
            <div className="absolute left-0 top-0 bottom-0 w-1 bg-mci-red" />
            <span className={`font-mono text-[15px] font-bold tracking-wide flex-1 pr-3 break-all ${fullNumber ? 'text-white' : 'text-gray-500 font-normal text-sm'}`}>
              {fullNumber || 'Complete all selections above'}
            </span>
            <div className="flex items-center shrink-0">
              {copyToast && <span className="text-[11px] text-green-400 font-semibold mr-2">✓ Copied!</span>}
              {fullNumber && (
                <button type="button" onClick={copyNum} className="text-xs font-semibold px-3 py-1.5 rounded border border-gray-500 bg-white text-gray-800">
                  📋 Copy
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              disabled={!canAdd}
              onClick={handleAddToRegister}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-mci-red text-white border-mci-red uppercase tracking-wide h-9 disabled:opacity-35 hover:bg-mci-red-dark"
            >
              + Add to Register
            </button>
            {category === 'om' && fullNumber && (
              <button
                type="button"
                disabled={!canOpenOm}
                onClick={openOMBuilder}
                title={
                  needsWetTemplate && !wetTemplateReady
                    ? 'Select a WET System O&M Template first'
                    : needsPsTemplate && !psTemplateReady
                      ? 'Select a Flowtronex System O&M Template first'
                      : undefined
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-indigo-900 text-white border-indigo-900 uppercase tracking-wide h-9 hover:bg-indigo-950 disabled:opacity-35"
              >
                Open O&M Builder →
              </button>
            )}
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-transparent text-gray-500 border-gray-300 uppercase tracking-wide h-9 hover:bg-gray-50"
            >
              ↺ Reset
            </button>
          </div>
          {needsWetTemplate && !wetTemplateReady && fullNumber ? (
            <p className="text-[11px] text-amber-700 mt-2">
              Select a <strong>WET System O&M Template</strong> above before opening the builder.
            </p>
          ) : null}
          {needsPsTemplate && !psTemplateReady && fullNumber ? (
            <p className="text-[11px] text-amber-700 mt-2">
              Select a <strong>Flowtronex System O&M Template</strong> above before opening the builder.
            </p>
          ) : null}
        </div>

        <div className="bg-white border border-mci-border rounded-md p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-bold uppercase tracking-wider text-mci-charcoal">Document Register</span>
              <span className="text-xs text-gray-400 font-semibold bg-gray-100 px-2 py-0.5 rounded-full">
                {register.length} document{register.length !== 1 ? 's' : ''}
              </span>
            </div>
            {register.length > 0 && (
              <div className="flex gap-1.5">
                <button type="button" onClick={exportCSV} className="text-xs font-semibold px-3 py-1.5 rounded border border-mci-border bg-white">
                  ↓ Export CSV
                </button>
                <button type="button" onClick={clearAll} className="text-xs font-semibold px-3 py-1.5 rounded border border-gray-300 text-gray-500">
                  🗑 Clear all
                </button>
              </div>
            )}
          </div>

          {registerNote ? <p className="text-xs text-amber-700 mb-2">{registerNote}</p> : null}

          {register.length === 0 ? (
            <div className="py-8 text-center text-gray-300 text-sm">
              No documents in the shared register yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-gray-100">
                    {['#', 'Document Number', 'Status', 'Client', 'Description', 'Proj. Type', 'Category', 'Doc Type', 'Revision', ''].map((h) => (
                      <th key={h} className="text-[10px] font-bold text-gray-400 uppercase tracking-wider py-1.5 px-2 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {register.map((r, idx) => {
                    const projCls: Record<string, string> = {
                      PS: 'bg-blue-50 text-blue-700',
                      CP: 'bg-green-50 text-green-700',
                      TRT: 'bg-orange-50 text-orange-700',
                      FB: 'bg-purple-50 text-purple-700',
                    };
                    const catLabel = { eng: 'Engineering', proc: 'Procedure', om: 'O&M' }[r.category] || r.category;
                    return (
                      <tr key={r.id} className={`border-b border-gray-50 hover:bg-gray-50 ${r.status === 'Superseded' ? 'opacity-55' : ''}`}>
                        <td className="text-[11px] text-gray-300 px-2 py-2">{idx + 1}</td>
                        <td className="px-2 py-2">
                          <span className="font-mono text-[11px] font-bold text-mci-red bg-mci-red-light px-2 py-0.5 rounded border border-mci-red-mid whitespace-nowrap">
                            {r.documentNumber}
                          </span>
                        </td>
                        <td className="px-2 py-2">
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${r.status === 'Current' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-400'}`}>
                            {r.status}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-xs text-purple-800 font-medium">{r.client || '—'}</td>
                        <td className="px-2 py-2 text-xs text-cyan-800 max-w-[140px] truncate" title={r.description}>{r.description || '—'}</td>
                        <td className="px-2 py-2">
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${projCls[r.projectType] || ''}`}>
                            {r.projectType} – {r.projectTypeName}
                          </span>
                        </td>
                        <td className="px-2 py-2">
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-violet-50 text-violet-800">{catLabel}</span>
                        </td>
                        <td className="px-2 py-2 text-xs text-gray-600">{r.docType} – {r.docTypeName}</td>
                        <td className="px-2 py-2">
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${r.revisionType === 'review' ? 'bg-blue-50 text-blue-700' : 'bg-green-50 text-green-700'}`}>
                            {formatRevisionTag(r.revision)}
                          </span>
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          {r.category === 'om' && r.status === 'Current' && (
                            <button
                              type="button"
                              onClick={() => openOMFromRegister(r)}
                              className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-900 text-white mr-1"
                            >
                              O&M
                            </button>
                          )}
                          <button type="button" onClick={() => removeEntry(r.id)} className="text-[11px] px-2 py-0.5 rounded border border-gray-200 text-gray-400">
                            ×
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <footer className="bg-mci-charcoal px-5 py-2 flex justify-between text-[10px] text-gray-500 uppercase tracking-wider mt-4">
        <span>MCI Document Control System</span>
        <span className="font-mono">Document Control</span>
      </footer>
    </div>
  );
}
