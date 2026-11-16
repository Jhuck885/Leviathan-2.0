import { NextResponse } from 'next/server';
import { DRIVE_DRAFTS_FOLDER_ID } from '@/lib/drive-cabinet';
import { driveDraftsConfigured } from '@/lib/drive-drafts';

export const runtime = 'nodejs';

// Read-only: books reach Drive only through Save Draft (saveBook), which validates them first.

export async function GET() {
  return NextResponse.json({
    configured: driveDraftsConfigured(),
    folderId: DRIVE_DRAFTS_FOLDER_ID,
    folderUrl: 'https://drive.google.com/drive/folders/' + DRIVE_DRAFTS_FOLDER_ID,
  });
}
