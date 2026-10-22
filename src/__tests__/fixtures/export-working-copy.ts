// Golden for "Export working copy (.json)" (was "Download official snapshot"): file name and sha256
// of the bytes main 5079abf's downloadOfficialSnapshot writes for this draft at 2026-10-21T17:00Z.
import { vi } from 'vitest';
import { createHash } from 'node:crypto';
import type { LiveCartaDraft } from '@/lib/om-official-snapshot';

export const GOLDEN_DRAFT: LiveCartaDraft = {
  projectType: 'TRT',
  docType: 'OMM',
  documentNumber: 'MCI\u2013TRT-9999997\u2013R0A\u2013OMM\u2013REV0',
  fields: { s1_1: 'Scope <b>H2O2</b> 10 ft{sup:2}', s1_2: '', s2_1: 'Dosing pump' },
  customSections: { 2: [{ id: 'c1', num: '2.9', title: 'Custom', level: 2 }] },
  sectionOverrides: { hidden: ['s9'], landscape: {} },
  cover: { client: 'E2E 9999997 R0A', systemImageDataUrl: '' },
  revisionRows: [{ rev: '0', date: '2026-10-21', description: 'Issued' }],
  mediaMap: { s2_1: { images: [], tables: [{ id: 't1', rows: [['A', 'B']] }], alerts: [] } },
};
export const GOLDEN_NAME = 'MCI_TRT-9999997_R0A_OMM_REV0-TEMPLATE-SNAPSHOT.json';
export const GOLDEN_SHA256 = '47402eebd9236187b23c533445abc8b03ee2e53889d0b0ab270fec732e8539fa';

export function captureDownloads() {
  const out: { name: string; blob: Blob }[] = [];
  let last: Blob | null = null;
  URL.createObjectURL = ((b: Blob) => {
    last = b;
    return 'blob:golden';
  }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    out.push({ name: this.download, blob: last as Blob });
  });
  return out;
}
// jsdom's Blob has no arrayBuffer(); FileReader reads the exact bytes.
export const blobBytes = (b: Blob) =>
  new Promise<Buffer>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(Buffer.from(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(b);
  });
export const sha256 = async (b: Blob) => createHash('sha256').update(await blobBytes(b)).digest('hex');
