import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma, isDatabaseConfigured } from '@/lib/prisma';
import {
  BOM_MAX_FILE_BYTES,
  detectBomFileType,
  normalizeProjectNumber,
  parseCsv,
  validateBomRows,
} from '@/lib/bom-import';

export const runtime = 'nodejs';

type Params = { params: Promise<{ projectNumber: string }> };

type Guard = { ok: false; error: NextResponse } | { ok: true; email: string; projectNumber: string };

async function guard(params: Params['params']): Promise<Guard> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return { ok: false, error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  const projectNumber = normalizeProjectNumber(decodeURIComponent((await params).projectNumber));
  if (!projectNumber) {
    return { ok: false, error: NextResponse.json({ error: 'Invalid project number' }, { status: 400 }) };
  }
  if (!isDatabaseConfigured()) {
    return { ok: false, error: NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 }) };
  }
  return { ok: true, email: session.user.email, projectNumber };
}

export async function GET(_req: NextRequest, { params }: Params) {
  const g = await guard(params);
  if (!g.ok) return g.error;
  try {
    const components = await prisma.projectComponent.findMany({
      where: { projectNumber: g.projectNumber },
      orderBy: { rowNumber: 'asc' },
    });
    return NextResponse.json({ projectNumber: g.projectNumber, components });
  } catch (err) {
    console.error('GET /api/projects/[projectNumber]/components', err);
    return NextResponse.json({ error: 'Failed to load components' }, { status: 500 });
  }
}

/** Upload a CSV/XLSX component list (multipart field "file"). Replaces the project's list only if every row is valid. */
export async function POST(req: NextRequest, { params }: Params) {
  const g = await guard(params);
  if (!g.ok) return g.error;

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') {
    return NextResponse.json({ error: 'Attach a CSV or XLSX file in the "file" field.' }, { status: 400 });
  }
  const type = detectBomFileType(file.name);
  if (!type) return NextResponse.json({ error: 'Only .csv and .xlsx files are supported.' }, { status: 400 });
  if (file.size > BOM_MAX_FILE_BYTES) {
    return NextResponse.json({ error: 'File is larger than 2 MB.' }, { status: 413 });
  }

  let rows: unknown[][];
  try {
    if (type === 'csv') {
      rows = parseCsv(await file.text());
    } else {
      const { readSheet } = await import('read-excel-file/node');
      rows = (await readSheet(Buffer.from(await file.arrayBuffer()))) as unknown[][];
    }
  } catch {
    return NextResponse.json({ error: 'Could not read the file.' }, { status: 400 });
  }

  const { components, errors } = validateBomRows(rows);
  if (errors.length) {
    return NextResponse.json({ error: 'The file has invalid rows; nothing was imported.', errors }, { status: 422 });
  }

  try {
    await prisma.$transaction([
      prisma.projectComponent.deleteMany({ where: { projectNumber: g.projectNumber } }),
      prisma.projectComponent.createMany({
        data: components.map((c) => ({
          ...c,
          projectNumber: g.projectNumber,
          sourceFile: file.name.slice(0, 200),
          createdBy: g.email,
        })),
      }),
    ]);
    return NextResponse.json({ projectNumber: g.projectNumber, imported: components.length });
  } catch (err) {
    console.error('POST /api/projects/[projectNumber]/components', err);
    return NextResponse.json({ error: 'Failed to save components' }, { status: 500 });
  }
}
