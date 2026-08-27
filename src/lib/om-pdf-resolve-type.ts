import { projectTypeFromDocumentNumber } from './om-cover-panel-brand';

export function resolveExportProjectType(
  projectType: string | undefined,
  filename: string,
  htmlBody: string
): string {
  const fromFile = projectTypeFromDocumentNumber(filename);
  if (fromFile) return fromFile;
  const fromHtml = projectTypeFromDocumentNumber(htmlBody.slice(0, 8000));
  if (fromHtml) return fromHtml;
  const explicit = (projectType || '').trim().toUpperCase();
  if (explicit === 'TRT' || explicit === 'PS' || explicit === 'FB' || explicit === 'CP') {
    return explicit;
  }
  return 'PS';
}
