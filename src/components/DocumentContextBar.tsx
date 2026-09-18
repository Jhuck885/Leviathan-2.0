'use client';

import { useEffect, useState } from 'react';
import { coverProjectNumberLine } from '@/lib/om-front-matter';
import { projectTypeFromDocumentNumber } from '@/lib/om-cover-panel-brand';
import { coverDocTypeCode } from '@/lib/om-cover-project-number';
import { docTypeNameFor } from '@/lib/om-wsp-detect';
import { syncStoredDivisionFromDocumentNumber } from '@/lib/om-sync-division-storage';
import { isStaleWetProjectPhrase } from '@/lib/om-replace-wet-leak';
import { RenameDocumentDialog } from './RenameDocumentDialog';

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
};

type Props = {
  ctx: DocCtx;
  onCtxChange: (next: DocCtx) => void;
};

export function DocumentContextBar({ ctx, onCtxChange }: Props) {
  const [renameOpen, setRenameOpen] = useState(false);

  useEffect(() => {
    const type = projectTypeFromDocumentNumber(ctx.documentNumber);
    const kind = coverDocTypeCode(ctx.documentNumber, ctx.docType);
    const current = (ctx.projectType || '').toUpperCase();
    const staleDesc = type === 'PS' && isStaleWetProjectPhrase(ctx.description);
    const typeOk = !type || type === current;
    const kindOk = !kind || String(ctx.docType || '').toUpperCase() === kind;
    if (typeOk && kindOk && !staleDesc) {
      syncStoredDivisionFromDocumentNumber(ctx.documentNumber);
      return;
    }
    const next: DocCtx = { ...ctx };
    if (type) next.projectType = type;
    if (kind) {
      next.docType = kind;
      next.docTypeName = docTypeNameFor(kind);
    }
    if (type === 'PS') {
      next.wetTemplateId = undefined;
      if (staleDesc) next.description = '';
    }
    syncStoredDivisionFromDocumentNumber(ctx.documentNumber);
    onCtxChange(next);
  }, [ctx, onCtxChange]);

  const shownType = coverDocTypeCode(ctx.documentNumber, ctx.docType) || ctx.docType;
  const shownName = docTypeNameFor(shownType) || ctx.docTypeName;

  const projectNumberDisplay = coverProjectNumberLine({
    projectType: ctx.projectType,
    projectNumber: ctx.projectNumber,
    documentNumber: ctx.documentNumber,
    docType: shownType,
  });

  return (
    <>
      <div className="bg-white border border-mci-border rounded-md p-3.5 mb-4 grid grid-cols-2 gap-2.5">
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
            Document Number
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-[13px] font-medium font-mono break-all">{ctx.documentNumber}</div>
            <button
              type="button"
              onClick={() => setRenameOpen(true)}
              className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded border border-gray-300 text-gray-600 hover:border-mci-red hover:text-mci-red"
              title="Correct a wrong document number without losing O&M progress"
            >
              Change number
            </button>
          </div>
        </div>
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
            Document Type
          </label>
          <div className="text-[13px] font-medium">
            {shownType} – {shownName}
          </div>
        </div>
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
            Client
          </label>
          <div className="text-[13px] font-medium">{ctx.client || '—'}</div>
        </div>
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
            Project Number
          </label>
          <div className="text-[13px] font-medium font-mono">{projectNumberDisplay}</div>
        </div>
      </div>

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
        }}
        onClose={() => setRenameOpen(false)}
        onRenamed={({ to, ctx: next }) => {
          const type =
            projectTypeFromDocumentNumber(to) ||
            String(next.projectType ?? ctx.projectType);
          const kind = coverDocTypeCode(to, String(next.docType ?? ctx.docType));
          onCtxChange({
            ...ctx,
            documentNumber: to,
            projectNumber: String(next.projectNumber ?? ctx.projectNumber),
            client: String(next.client ?? ctx.client),
            description: String(next.description ?? ctx.description),
            projectType: type,
            revision: String(next.revision ?? ctx.revision),
            revisionLabel: String(next.revisionLabel ?? ctx.revisionLabel),
            docType: kind || String(next.docType ?? ctx.docType),
            docTypeName: kind ? docTypeNameFor(kind) : String(next.docTypeName ?? ctx.docTypeName),
            wetTemplateId: type === 'PS' ? undefined : ctx.wetTemplateId,
          });
        }}
      />
    </>
  );
}
