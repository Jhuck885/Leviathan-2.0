/** Owner-only reusable Carta skeletons. OMM and WSP stay on separate lists. */

export type UserTemplateDivision = 'PS' | 'TRT';
export type CartaDocKind = 'OMM' | 'WSP';

export type UserTemplateSnapshot = {
  fields: Record<string, string>;
  customSections: Record<string, unknown>;
  sectionOverrides: Record<string, unknown>;
  mediaMap: Record<string, unknown>;
};

export type UserTemplate = {
  id: string;
  name: string;
  hint: string;
  division: UserTemplateDivision;
  kind: CartaDocKind;
  ownerEmail: string;
  createdAt: string;
  snapshot: UserTemplateSnapshot;
};

const KEY = 'mci_carta_user_templates';

function readAll(): UserTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((row: UserTemplate) => ({
      ...row,
      kind: row.kind === 'WSP' ? 'WSP' : 'OMM',
    }));
  } catch {
    return [];
  }
}

function compactRow(row: UserTemplate): UserTemplate {
  return {
    ...row,
    snapshot: {
      fields: row.snapshot?.fields || {},
      customSections: row.snapshot?.customSections || {},
      sectionOverrides: row.snapshot?.sectionOverrides || {},
      mediaMap: {},
    },
  };
}

function writeAll(list: UserTemplate[]): void {
  const attempts: UserTemplate[][] = [list, list.map(compactRow)];
  let last: unknown = null;
  for (const attempt of attempts) {
    try {
      localStorage.setItem(KEY, JSON.stringify(attempt));
      return;
    } catch (err) {
      last = err;
    }
  }
  throw new Error(
    'Browser storage is full. Use Download official snapshot instead of Save.'
  );
}

export function listUserTemplates(
  ownerEmail: string,
  division: UserTemplateDivision,
  kind: CartaDocKind = 'OMM'
): UserTemplate[] {
  const email = (ownerEmail || '').trim().toLowerCase();
  return readAll().filter(
    (t) =>
      t.ownerEmail.toLowerCase() === email &&
      t.division === division &&
      (t.kind || 'OMM') === kind
  );
}

export function getUserTemplate(id: string): UserTemplate | null {
  return readAll().find((t) => t.id === id) || null;
}

export function isUserTemplateId(id: string | undefined | null): boolean {
  return !!id && String(id).startsWith('user:');
}

export function stripMediaLikeBlank(mediaMap: Record<string, any> | null | undefined): Record<string, any> {
  const out: Record<string, any> = {};
  if (!mediaMap || typeof mediaMap !== 'object') return out;
  Object.entries(mediaMap).forEach(([key, media]) => {
    if (!media || typeof media !== 'object') return;
    out[key] = {
      images: [],
      pdfs: [],
      hmiPlates: [],
      alerts: Array.isArray(media.alerts) ? media.alerts : [],
      tables: Array.isArray(media.tables) ? media.tables : [],
    };
  });
  return out;
}

export function saveUserTemplate(opts: {
  name: string;
  hint?: string;
  division: UserTemplateDivision;
  kind?: CartaDocKind;
  ownerEmail: string;
  fields: Record<string, string>;
  customSections: unknown;
  sectionOverrides: unknown;
  mediaMap?: Record<string, any>;
}): UserTemplate {
  const name = String(opts.name || '').trim() || 'Untitled template';
  const ownerEmail = String(opts.ownerEmail || '').trim().toLowerCase();
  const kind: CartaDocKind = opts.kind === 'WSP' ? 'WSP' : 'OMM';
  const row: UserTemplate = {
    id: 'user:' + Date.now().toString(36),
    name,
    hint: String(
      opts.hint ||
        (kind === 'WSP'
          ? 'Your Written Specs skeleton. Engineers add or delete sections per job.'
          : 'Your saved O&M skeleton. Branding follows PS / TRT.')
    ).trim(),
    division: opts.division,
    kind,
    ownerEmail,
    createdAt: new Date().toISOString(),
    snapshot: {
      fields: { ...(opts.fields || {}) },
      customSections: (opts.customSections || {}) as Record<string, unknown>,
      sectionOverrides: (opts.sectionOverrides || {}) as Record<string, unknown>,
      mediaMap: stripMediaLikeBlank(opts.mediaMap),
    },
  };
  writeAll([...readAll(), compactRow(row)]);
  return row;
}

export function deleteUserTemplate(id: string, ownerEmail: string): void {
  const email = (ownerEmail || '').trim().toLowerCase();
  writeAll(readAll().filter((t) => !(t.id === id && t.ownerEmail.toLowerCase() === email)));
}

export function seedDraftFromUserTemplate(
  documentNumber: string,
  ctx: Record<string, unknown>,
  template: UserTemplate
): void {
  if (typeof window === 'undefined') return;
  const snap = template.snapshot || {
    fields: {},
    customSections: {},
    sectionOverrides: {},
    mediaMap: {},
  };
  const draft = {
    documentNumber,
    ctx,
    fields: { ...(snap.fields || {}) },
    customSections: snap.customSections || {},
    mediaMap: snap.mediaMap || {},
    cover: {},
    revisionRows: [],
    sectionOverrides: snap.sectionOverrides || { hidden: [], titles: {}, numbers: {} },
    status: 'draft',
    savedAt: new Date().toISOString(),
  };
  localStorage.setItem('mci_om_draft_' + documentNumber, JSON.stringify(draft));
}
