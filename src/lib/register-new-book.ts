import { bareRevision, buildBaseKey, documentNumberJobFields, getRevisionLabel, parseDocumentNumber } from '@/domain/document-number';
import { getProjectType, PROJECT_TYPES } from '@/domain/config/project-types';
import { ENGINEERING_TYPES, OM_DOC_TYPES, PROCEDURE_TYPES } from '@/domain/config/taxonomies';
import type { DocumentCategory, DocumentRegisterEntry, RevisionType } from '@/domain/types';
import {
  getPrismaDocumentRegisterRepository,
  registerCurrentConflictMessage,
} from '@/repositories/implementations/prisma-document-register-repository';
import { isPlaceholderDocNumber } from './om-unnumbered';
import { isPcnNumber } from './om-number-target';
import { isDatabaseConfigured } from './prisma';

export function categoryFor(docType: string, ctx: Record<string, unknown>): DocumentCategory {
  const given = String(ctx.category || '');
  if (given === 'eng' || given === 'proc' || given === 'om') return given;
  const code = docType.toUpperCase();
  if (code === 'WSP') return 'eng';
  if (code === 'SOP' || code === 'MNT') return 'proc';
  return 'om';
}

export function nameForDocType(docType: string, fallback: string): string {
  const code = docType.toUpperCase();
  const lists = [...OM_DOC_TYPES, ...PROCEDURE_TYPES, ...Object.values(ENGINEERING_TYPES).flat()];
  const hit = lists.find(([c]) => c === code);
  return hit ? hit[1] : fallback || code;
}

export function revisionKind(bare: string): RevisionType {
  return /^[A-E]$/i.test(bare) ? 'approval' : 'review';
}

export type NewRegisterRow = Omit<DocumentRegisterEntry, 'id' | 'createdAt' | 'updatedAt'>;

/**
 * The Current register row for a book stored under `documentNumber`. Every number field comes
 * from the number itself (as the register's add route requires); client and description from the
 * book. Null when the number cannot be registered this way (unparseable or unnumbered).
 */
export function registerRowForNumber(
  documentNumber: string,
  ctx: Record<string, unknown>,
  email: string
): NewRegisterRow | null {
  if (isPlaceholderDocNumber(documentNumber)) return null;
  if (isPcnNumber(documentNumber)) return pcnRow(documentNumber, ctx, email);
  const parsed = parseDocumentNumber(documentNumber);
  if (!parsed || parsed.docType === 'PCN') return null;
  let projectTypeName: string;
  try {
    projectTypeName = getProjectType(parsed.projectType).name;
  } catch {
    return null;
  }
  const job = documentNumberJobFields(documentNumber);
  const revision = bareRevision(parsed.revision).toUpperCase();
  return {
    documentNumber,
    baseKey: parsed.baseKey,
    projectType: parsed.projectType,
    projectTypeName,
    projectNumber: parsed.projectNumber,
    client: String(ctx.client || job?.client || '').trim(),
    description: String(ctx.description || job?.description || '').trim(),
    category: categoryFor(parsed.docType, ctx),
    docType: parsed.docType,
    docTypeName: nameForDocType(parsed.docType, String(ctx.docTypeName || '')),
    revision,
    revisionType: revisionKind(revision),
    revisionLabel: getRevisionLabel(revision),
    status: 'Current',
    supersededBy: null,
    createdBy: email,
  };
}

/**
 * A PCN number (PCN-<n>) carries no division or revision: both come from the book, as the
 * generator takes them from its fields. Null when the book does not say them.
 */
function pcnRow(documentNumber: string, ctx: Record<string, unknown>, email: string): NewRegisterRow | null {
  const projectType = String(ctx.projectType || '').toUpperCase();
  const project = PROJECT_TYPES.find((p) => p.code === projectType);
  const revision = bareRevision(String(ctx.revision || '')).toUpperCase();
  const projectNumber = documentNumber.trim().replace(/^PCN-/i, '');
  const baseKey = project ? buildBaseKey(project.code, projectNumber, 'PCN') : null;
  if (!project || !baseKey || !/^[0-9A-Z.]+$/.test(revision)) return null;
  return {
    documentNumber,
    baseKey,
    projectType: project.code,
    projectTypeName: project.name,
    projectNumber,
    client: String(ctx.client || '').trim(),
    description: String(ctx.description || '').trim(),
    category: 'eng',
    docType: 'PCN',
    docTypeName: nameForDocType('PCN', String(ctx.docTypeName || '')),
    revision,
    revisionType: revisionKind(revision),
    revisionLabel: getRevisionLabel(revision),
    status: 'Current',
    supersededBy: null,
    createdBy: email,
  };
}

export const REGISTER_UNAVAILABLE_MESSAGE = 'Could not check the register, so no book was stored. Try again.';

/** A book on a new number could not get its register row, so nothing was stored. */
export class RegisterGateError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 | 503,
    readonly cause?: unknown
  ) {
    super(message);
    this.name = 'RegisterGateError';
  }
}

export type RegisterMode =
  /** Copy to new number: the number must be new to the register, as Register & Open requires. */
  | 'new'
  /** Assign or correct a number: a Current row already on the register for exactly this number is used as it is. */
  | 'existing-ok'
  /** A register row's O&M button: the number's Current row must already be on the register; none is added. */
  | 'existing';

/**
 * Stores a book on a number together with its register row, so neither is left without the other.
 * The number passes Register & Open's gate (a valid number, no Current row for the document), the
 * row is added first, then `store` runs; if it fails the row is removed and the error rethrown.
 */
export async function storeWithRegisterRow<T>(opts: {
  documentNumber: string;
  ctx: Record<string, unknown>;
  email: string;
  mode: RegisterMode;
  store: () => Promise<T>;
}): Promise<{ result: T; entry: DocumentRegisterEntry; created: boolean }> {
  const n = opts.documentNumber;
  if (!isDatabaseConfigured()) throw new RegisterGateError(REGISTER_UNAVAILABLE_MESSAGE, 503);
  const repo = getPrismaDocumentRegisterRepository();
  const read = async <R>(fn: () => Promise<R>): Promise<R> => {
    try {
      return await fn();
    } catch (err) {
      console.error('register check before storing a book', err);
      throw new RegisterGateError(REGISTER_UNAVAILABLE_MESSAGE, 503, err);
    }
  };
  const exact = await read(() => repo.getByDocumentNumber(n));
  if (exact) {
    if ((opts.mode === 'existing-ok' || opts.mode === 'existing') && exact.status === 'Current') {
      return { result: await opts.store(), entry: exact, created: false };
    }
    throw new RegisterGateError(
      exact.status === 'Current'
        ? registerCurrentConflictMessage(exact.documentNumber)
        : `${exact.documentNumber} is already in the register (${exact.status}). Pick a different number.`,
      409
    );
  }
  const row = opts.mode === 'existing' ? null : registerRowForNumber(n, opts.ctx, opts.email);
  if (!row) {
    throw new RegisterGateError(
      `${n} is not in the register. Register it with Register & Open in the Document Number Generator first.`,
      409
    );
  }
  const current = await read(() => repo.getCurrentByBaseKey(row.baseKey));
  if (current) throw new RegisterGateError(registerCurrentConflictMessage(current.documentNumber), 409);
  let entry: DocumentRegisterEntry;
  try {
    entry = await repo.add(row);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (/already/i.test(message)) throw new RegisterGateError(message, 409, err);
    // Another request added this number first (the register's unique documentNumber).
    if ((err as { code?: unknown } | null)?.code === 'P2002') {
      throw new RegisterGateError(`${n} is already in the register. Pick a different number.`, 409, err);
    }
    console.error('register add before storing a book', err);
    throw new RegisterGateError(REGISTER_UNAVAILABLE_MESSAGE, 503, err);
  }
  try {
    return { result: await opts.store(), entry, created: true };
  } catch (err) {
    // The store's error is the one that surfaces; a failed take-back is logged.
    try {
      await repo.remove(entry.id);
    } catch (removeErr) {
      console.error(`register row ${entry.id} for ${n} not removed after the book was not stored`, removeErr);
    }
    throw err;
  }
}
