import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import {
  bareRevision,
  getRevisionLabel,
  parseDocumentNumber,
  replaceRevisionSegment,
} from '@/domain/document-number';
import { getProjectType } from '@/domain/config/project-types';
import { copyBookForward, deleteBook, loadBook, revisionAfter } from '@/lib/draft-cabinet';
import { isLaterRevision } from '@/lib/revision-order';
import { looseNumberKey } from '@/lib/loose-number';
import { getPrismaDocumentRegisterRepository } from '@/repositories/implementations/prisma-document-register-repository';
import { RegisterRevisionError, REVISION_FROM_AMBIGUOUS_CODE, SUPERSEDED_CODE } from '@/lib/draft-number-guard';
import { BodyFontSizeError } from '@/lib/om-body-typo';
import { categoryFor, nameForDocType, revisionKind } from '@/lib/register-new-book';
import { errorResponse, readJsonBody, PublicError } from '@/lib/api-errors';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let to = '';
  let copied = false;
  try {
    const body = await readJsonBody(req);
    const from = String(body.from || '').trim();
    const revision = bareRevision(String(body.revision || ''));
    const changeDescription = String(body.changeDescription || '').trim();
    if (!from || !revision) {
      return NextResponse.json(
        { error: 'The current number and the next revision are required.' },
        { status: 400 }
      );
    }

    // Build the new number from the stored spelling (the register row the request matches, else
    // the saved book), so a lower-case or en-dash request cannot create a new number spelled that way.
    const repo = getPrismaDocumentRegisterRepository();
    const prior = await repo.getByDocumentNumber(from);
    const storedSpelling = prior?.documentNumber || String((await loadBook(from))?.documentNumber ?? '').trim();
    const base =
      storedSpelling && storedSpelling !== from && looseNumberKey(storedSpelling) === looseNumberKey(from)
        ? storedSpelling
        : from;

    const identity = parseDocumentNumber(base);
    if (!identity) {
      return NextResponse.json(
        { error: 'This document number is not in the MCI format, so it cannot be revised from here.' },
        { status: 400 }
      );
    }
    if (bareRevision(identity.revision).toUpperCase() === revision.toUpperCase()) {
      return NextResponse.json(
        { error: 'Pick the next revision. This one is already the current revision.' },
        { status: 400 }
      );
    }

    // Only the Current revision can be revised; an older one would carry stale content forward.
    if (prior?.status === 'Superseded') {
      const current = await revisionAfter(prior);
      return NextResponse.json(
        {
          error: current
            ? `REV ${bareRevision(identity.revision)} is superseded. The current revision is REV ${current}; open REV ${current} and revise from there.`
            : `REV ${bareRevision(identity.revision)} is superseded. Open the current revision and revise from there.`,
          code: SUPERSEDED_CODE,
        },
        { status: 409 }
      );
    }
    // The next revision must come after the current one (0.1–0.5, then A–E), never before it.
    const currentRow = await repo.getCurrentByBaseKey(identity.baseKey);
    const latest = [bareRevision(identity.revision), currentRow?.revision ? bareRevision(currentRow.revision) : '']
      .filter(Boolean)
      .find((rev) => !isLaterRevision(revision, rev));
    if (latest) {
      return NextResponse.json(
        { error: `REV ${revision} comes before REV ${latest}. Pick a revision after REV ${latest}.` },
        { status: 400 }
      );
    }

    const nextNumber = replaceRevisionSegment(base, revision);
    const nextIdentity = nextNumber ? parseDocumentNumber(nextNumber) : null;
    if (!nextNumber || !nextIdentity || nextIdentity.baseKey !== identity.baseKey) {
      return NextResponse.json(
        { error: 'The next revision must keep the same project and document type.' },
        { status: 400 }
      );
    }
    to = nextNumber;

    const ctxIn =
      body.ctx && typeof body.ctx === 'object' ? (body.ctx as Record<string, unknown>) : {};
    const label = getRevisionLabel(revision);
    const fromBare = bareRevision(identity.revision);
    const saved = await copyBookForward({
      from,
      to,
      revision,
      revisionLabel: label,
      changeDescription,
      email: session.user.email,
    });
    copied = true;

    const project = getProjectType(identity.projectType);
    const entry = await repo.issueNextRevision({
      fromNumber: from,
      documentNumber: to,
      baseKey: identity.baseKey,
      projectType: identity.projectType,
      projectTypeName: prior?.projectTypeName || project.name,
      projectNumber: identity.projectNumber,
      client: String(ctxIn.client || prior?.client || ''),
      description: String(ctxIn.description || prior?.description || ''),
      category: prior?.category || categoryFor(identity.docType, ctxIn),
      docType: identity.docType,
      docTypeName: prior?.docTypeName || nameForDocType(identity.docType, String(ctxIn.docTypeName || '')),
      revision,
      revisionType: revisionKind(revision),
      revisionLabel: label,
      fromRevision: prior?.revision || fromBare,
      fromRevisionType: prior?.revisionType || revisionKind(fromBare),
      fromRevisionLabel: prior?.revisionLabel || getRevisionLabel(fromBare),
      createdBy: session.user.email,
      // A request spelled differently from the saved book must match a register row.
      onMissingFrom: saved.sourceNumber === from ? 'create' : 'refuse',
    });

    return NextResponse.json({ ...saved, from, to, revision, register: entry });
  } catch (err) {
    // The revision's register row was not written: take its book back (one retry), so no book
    // is left without its row. If both tries fail, say which book is left.
    if (copied && to) {
      let removed = false;
      for (let attempt = 1; attempt <= 2 && !removed; attempt++) {
        try {
          // Rollback of the copy just written: the revision's register row was never added.
          await deleteBook(to, { keepRegisterRow: true });
          removed = true;
        } catch (rollbackErr) {
          console.error(`POST /api/drafts/revise rollback (try ${attempt})`, rollbackErr);
        }
      }
      if (!removed) {
        console.error('POST /api/drafts/revise', err);
        return NextResponse.json(
          {
            error: `The revision was not issued, and its book ${to} could not be removed. Delete ${to} from the dashboard before trying again.`,
            code: 'REVISION_LEFTOVER_BOOK',
            leftover: to,
          },
          { status: 500 }
        );
      }
    }
    if (err instanceof BodyFontSizeError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof RegisterRevisionError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.code === REVISION_FROM_AMBIGUOUS_CODE ? 409 : 404 }
      );
    }
    if (err instanceof PublicError && /already/i.test(err.message)) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return errorResponse('POST /api/drafts/revise', err, 'Could not issue the revision.');
  }
}
