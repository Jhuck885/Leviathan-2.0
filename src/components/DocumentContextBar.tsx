'use client';

import {
  isPlaceholderDocNumber,
  manualStatusFields,
  unnumberedDisplayName,
  withoutManualStatus,
  type ManualStatus,
} from '@/lib/om-unnumbered';
import { useContext, useEffect, useId, useState } from 'react';
import { isOwner } from '@/lib/owner';
import { bookRole } from '@/lib/om-book-role';
import { ManualStatusBadge, type BadgeKind } from './ManualStatusBadge';
import { SessionEmailContext } from '@/lib/session-email-context';
import { projectTypeFromDocumentNumber } from '@/lib/om-cover-panel-brand';
import { coverDocTypeCode } from '@/lib/om-cover-project-number';
import { docTypeNameFor } from '@/lib/om-wsp-detect';
import { lockSession } from '@/lib/om-division-lock';
import { syncStoredDivisionFromDocumentNumber } from '@/lib/om-sync-division-storage';
import { isStaleWetProjectPhrase } from '@/lib/om-replace-wet-leak';
import { RenameDocumentDialog, saveSameNumberParameters } from './RenameDocumentDialog';
import { DocNumberText } from './DocNumberText';

export type DocCtx = {
  documentNumber: string;
  projectType: string;
  projectNumber: string;
  client: string;
  description: string;
  docType: string;
  docTypeName: string;
  revision: string;
  revisionLabel: string;
  wetTemplateId?: string;
  psTemplateId?: string;
  wspTemplateId?: string;
  blankDocument?: boolean;
  /** Exact copy: the outline is the source book's, not the number's built-in sections. */
  sourceOutline?: true;
  /** Label only, for an unnumbered manual. */
  manualStatus?: ManualStatus;
  /** A numbered Master: the number it was given. */
  masterNumber?: string;
  /** Owner-set picker name for a Master (not a rename of the key). */
  masterName?: string;
  workingOf?: string;
  /** Redacted Master GET carries role after the label was stripped. */
  role?: 'master' | 'working' | 'document';
};

type Props = {
  ctx: DocCtx;
  onCtxChange: (next: DocCtx) => void;
};

export function DocumentContextBar({ ctx, onCtxChange }: Props) {
  const [renameOpen, setRenameOpen] = useState(false);
  const fieldId = useId();
  const [client, setClient] = useState(ctx.client || '');
  const [description, setDescription] = useState(ctx.description || '');
  const [projectNumber, setProjectNumber] = useState(ctx.projectNumber || '');
  const [paramNote, setParamNote] = useState('');
  const [savingParams, setSavingParams] = useState(false);
  // Master is the owner's label (the server keeps the stored label for anyone else).
  const owner = isOwner(useContext(SessionEmailContext));
  const master = bookRole(ctx.documentNumber, ctx) === 'master';
  const readOnly = master && !owner;
  const roField =
    'w-full text-[13px] font-medium px-2 py-1 rounded border border-gray-200 bg-[#F5F5F5] text-[#4A4A4A]';

  useEffect(() => {
    const active = document.activeElement as HTMLElement | null;
    if (active?.dataset?.paramField) return;
    setClient(ctx.client || '');
    setDescription(ctx.description || '');
    setProjectNumber(ctx.projectNumber || '');
  }, [ctx.client, ctx.description, ctx.projectNumber]);

  useEffect(() => {
    const type = projectTypeFromDocumentNumber(ctx.documentNumber);
    const kind = coverDocTypeCode(ctx.documentNumber, ctx.docType);
    const current = (ctx.projectType || '').toUpperCase();
    // Same rule as lockSession: an exact copy keeps the source division and its template ids.
    // The number's division stays the register row and the print brand, and does not retarget the outline.
    const locked = lockSession({
      projectType: ctx.projectType,
      documentNumber: ctx.documentNumber,
      docType: kind || ctx.docType,
      wetTemplateId: ctx.wetTemplateId,
      psTemplateId: ctx.psTemplateId,
      wspTemplateId: ctx.wspTemplateId,
      blankDocument: ctx.blankDocument,
      sourceOutline: ctx.sourceOutline,
    });
    const keepSource = !!type && locked.division !== type;
    const staleDesc = !keepSource && type === 'PS' && isStaleWetProjectPhrase(ctx.description);
    const typeOk = keepSource || !type || type === current;
    const kindOk = !kind || String(ctx.docType || '').toUpperCase() === kind;
    if (typeOk && kindOk && !staleDesc) {
      syncStoredDivisionFromDocumentNumber(ctx.documentNumber);
      return;
    }
    const next: DocCtx = { ...ctx };
    if (type && !keepSource) next.projectType = type;
    if (kind) {
      next.docType = kind;
      next.docTypeName = docTypeNameFor(kind);
    }
    if (type === 'PS' && !keepSource) {
      next.wetTemplateId = undefined;
      if (staleDesc) next.description = '';
    }
    syncStoredDivisionFromDocumentNumber(ctx.documentNumber);
    onCtxChange(next);
  }, [ctx, onCtxChange]);

  const unnumbered = isPlaceholderDocNumber(ctx.documentNumber);
  const shownType = coverDocTypeCode(ctx.documentNumber, ctx.docType) || ctx.docType;
  const shownName = docTypeNameFor(shownType) || ctx.docTypeName;

  const saveParameters = async () => {
    if (readOnly) return;
    const patch = {
      client: client.trim(),
      description: description.trim(),
      projectNumber: projectNumber.trim(),
    };
    if (
      patch.client === (ctx.client || '').trim() &&
      patch.description === (ctx.description || '').trim() &&
      patch.projectNumber === (ctx.projectNumber || '').trim()
    ) {
      return;
    }
    setSavingParams(true);
    setParamNote('');
    const result = await saveSameNumberParameters(ctx.documentNumber, patch);
    setSavingParams(false);
    if (!result.ok) {
      setParamNote(result.error);
      return;
    }
    onCtxChange({
      ...ctx,
      client: patch.client,
      description: patch.description,
      projectNumber: patch.projectNumber,
    });
    setParamNote('Saved client, description, and project number.');
  };

  return (
    <>
      <div className="bg-white border border-mci-border rounded-md p-3.5 mb-4 grid grid-cols-2 gap-2.5">
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-gray-600 block mb-0.5">
            Document Number
          </label>
          {unnumbered ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-[13px] font-medium">
                {unnumberedDisplayName(ctx.documentNumber) ||
                  (bookRole(ctx.documentNumber, ctx) === 'master'
                    ? String(ctx.masterName || '').trim() ||
                      `${String(ctx.projectType || 'PS').toUpperCase()} Master (unnamed)`
                    : 'Unnumbered')}
              </div>
              <ManualStatusBadge
                kind={((): BadgeKind => {
                  const role = bookRole(ctx.documentNumber, ctx);
                  if (role === 'master') return 'master';
                  if (ctx.workingOf) return 'working';
                  return 'working';
                })()}
                owner={owner}
              />
              {bookRole(ctx.documentNumber, ctx) !== 'master' ? (
                <button
                  type="button"
                  onClick={() => setRenameOpen(true)}
                  className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded border border-gray-300 text-gray-600 hover:border-mci-red hover:text-mci-red"
                  title="Give this manual its document number"
                >
                  Assign number
                </button>
              ) : null}
              {owner && bookRole(ctx.documentNumber, ctx) === 'master' ? (
                <div className="w-full mt-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-gray-600 block mb-0.5">
                    Name
                  </label>
                  <input
                    value={String(ctx.masterName || '')}
                    onChange={(e) => onCtxChange({ ...ctx, masterName: e.target.value, manualStatus: 'Master' })}
                    placeholder="Name it to show it in the picker"
                    className="w-full max-w-md text-[13px] px-2 py-1 rounded border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#1565A3]"
                    aria-label="Master name"
                  />
                  <p className="text-[10px] text-gray-600 mt-0.5">
                    Saving the name goes live for everyone. It does not change the key.
                  </p>
                </div>
              ) : null}
            </div>
          ) : (
          <div className="flex flex-wrap items-center gap-2">
            <DocNumberText className="block text-[13px] font-medium font-mono" value={ctx.documentNumber} />
            <button
              type="button"
              onClick={() => setRenameOpen(true)}
              className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded border border-gray-300 text-gray-600 hover:border-mci-red hover:text-mci-red"
              title="Correct a draft number, or issue the next revision"
            >
              Change number
            </button>
          </div>
          )}
        </div>
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-gray-600 block mb-0.5">
            Document Type
          </label>
          <div className="text-[13px] font-medium">
            {shownType} – {shownName}
          </div>
        </div>
        <div>
          <label htmlFor={`${fieldId}-client`} className="text-[10px] font-bold uppercase tracking-wider text-gray-600 block mb-0.5">
            Client
          </label>
          <input
            id={`${fieldId}-client`}
            type="text"
            value={client}
            onChange={(e) => setClient(e.target.value)}
            onBlur={saveParameters}
            data-param-field="client"
            readOnly={readOnly}
            disabled={readOnly}
            className={readOnly ? roField : 'w-full text-[13px] font-medium px-2 py-1 rounded border border-gray-200 focus:border-mci-red focus:outline-none'}
          />
        </div>
        <div>
          <label htmlFor={`${fieldId}-description`} className="text-[10px] font-bold uppercase tracking-wider text-gray-600 block mb-0.5">
            Description
          </label>
          <input
            id={`${fieldId}-description`}
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={saveParameters}
            data-param-field="description"
            readOnly={readOnly}
            disabled={readOnly}
            className={readOnly ? roField : 'w-full text-[13px] font-medium px-2 py-1 rounded border border-gray-200 focus:border-mci-red focus:outline-none'}
          />
        </div>
        <div>
          <label htmlFor={`${fieldId}-project`} className="text-[10px] font-bold uppercase tracking-wider text-gray-600 block mb-0.5">
            Project number
          </label>
          <input
            id={`${fieldId}-project`}
            type="text"
            value={projectNumber}
            onChange={(e) => setProjectNumber(e.target.value)}
            onBlur={saveParameters}
            data-param-field="project"
            readOnly={readOnly}
            disabled={readOnly}
            className={readOnly ? roField + ' font-mono' : 'w-full text-[13px] font-medium font-mono px-2 py-1 rounded border border-gray-200 focus:border-mci-red focus:outline-none'}
          />
        </div>
      </div>
      {paramNote ? <p className="text-[11px] text-gray-500 -mt-3 mb-4">{savingParams ? 'Saving…' : paramNote}</p> : null}

      <RenameDocumentDialog
        open={renameOpen}
        from={ctx.documentNumber}
        initialCtx={{
          projectNumber: ctx.projectNumber,
          client: ctx.client,
          description: ctx.description,
          projectType: ctx.projectType,
          revision: ctx.revision,
          revisionLabel: ctx.revisionLabel,
          docType: shownType,
          docTypeName: shownName,
          manualStatus: ctx.manualStatus,
        }}
        onClose={() => setRenameOpen(false)}
        onRenamed={({ to, ctx: next }) => {
          const kind = coverDocTypeCode(to, String(next.docType ?? ctx.docType));
          const numberType = projectTypeFromDocumentNumber(to);
          // Same rule as open: an exact copy keeps the source division. Any other book takes the
          // division in the new number (revise and correct both land here).
          const locked = lockSession({
            projectType: ctx.projectType,
            documentNumber: to,
            docType: kind || String(next.docType ?? ctx.docType),
            wetTemplateId: ctx.wetTemplateId,
            psTemplateId: ctx.psTemplateId,
            wspTemplateId: ctx.wspTemplateId,
            blankDocument: ctx.blankDocument,
            sourceOutline: ctx.sourceOutline,
          });
          const type =
            numberType && locked.division !== numberType
              ? locked.division
              : numberType || String(next.projectType ?? ctx.projectType);
          // The label comes from the book the server stored under `to`: Assign/correct keeps a Master
          // (marked with its new number); a copy or new revision never has one.
          const numbered: DocCtx = { ...withoutManualStatus({ ...ctx }), ...manualStatusFields(next, to) };
          onCtxChange({
            ...numbered,
            documentNumber: to,
            projectNumber: String(next.projectNumber ?? ctx.projectNumber),
            client: String(next.client ?? ctx.client),
            description: String(next.description ?? ctx.description),
            projectType: type,
            revision: String(next.revision ?? ctx.revision),
            revisionLabel: String(next.revisionLabel ?? ctx.revisionLabel),
            docType: kind || String(next.docType ?? ctx.docType),
            docTypeName: kind ? docTypeNameFor(kind) : String(next.docTypeName ?? ctx.docTypeName),
            wetTemplateId: locked.division === 'TRT' || type !== 'PS' ? ctx.wetTemplateId : undefined,
          });
        }}
      />
    </>
  );
}
