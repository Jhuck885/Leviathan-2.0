import { withoutManualStatus } from './om-unnumbered';

export type UserTemplateDivision = 'PS' | 'TRT' | 'CP';
export type CartaDocKind = 'OMM' | 'WSP';

export const USER_TEMPLATES_EVENT = 'mci-carta-user-templates';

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
  
  baseTemplateId?: string;
  snapshot: UserTemplateSnapshot;
};

const KEY = 'mci_carta_user_templates';

function asDivision(raw: unknown): UserTemplateDivision {
  const d = String(raw || '').toUpperCase();
  if (d === 'TRT' || d === 'CP' || d === 'PS') return d;
  return 'PS';
}

function asTemplate(row: Partial<UserTemplate> | Record<string, unknown>): UserTemplate | null {
  const id = String((row as UserTemplate).id || '');
  if (!id.startsWith('user:')) return null;
  const snap = ((row as UserTemplate).snapshot || {}) as Partial<UserTemplateSnapshot>;
  const kind = (row as UserTemplate).kind === 'WSP' ? 'WSP' : 'OMM';
  return {
    id,
    name: String((row as UserTemplate).name || 'Untitled template'),
    hint: String((row as UserTemplate).hint || ''),
    division: asDivision((row as UserTemplate).division),
    kind,
    ownerEmail: String((row as UserTemplate).ownerEmail || '').trim().toLowerCase(),
    createdAt: String((row as UserTemplate).createdAt || new Date().toISOString()),
    baseTemplateId: String((row as UserTemplate).baseTemplateId || ''),
    snapshot: {
      fields: (snap.fields || {}) as Record<string, string>,
      customSections: (snap.customSections || {}) as Record<string, unknown>,
      sectionOverrides: (snap.sectionOverrides || {}) as Record<string, unknown>,
      mediaMap: stripMediaLikeBlank(snap.mediaMap as Record<string, unknown>),
    },
  };
}

function readAll(): UserTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((row: UserTemplate) => asTemplate(row))
      .filter((row: UserTemplate | null): row is UserTemplate => !!row);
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
  for (const attempt of attempts) {
    try {
      localStorage.setItem(KEY, JSON.stringify(attempt));
      return;
    } catch {
      // try the compact copy next
    }
  }
  throw new Error(
    'Browser storage is full. Use Export working copy (.json) instead of Save.'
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

type StrippedMedia = { images: []; pdfs: []; hmiPlates: []; alerts: unknown[]; tables: unknown[] };

export function stripMediaLikeBlank(
  mediaMap: Record<string, unknown> | null | undefined
): Record<string, StrippedMedia> {
  const out: Record<string, StrippedMedia> = {};
  if (!mediaMap || typeof mediaMap !== 'object') return out;
  Object.entries(mediaMap).forEach(([key, media]) => {
    if (!media || typeof media !== 'object') return;
    const m = media as { alerts?: unknown; tables?: unknown };
    out[key] = {
      images: [],
      pdfs: [],
      hmiPlates: [],
      alerts: Array.isArray(m.alerts) ? m.alerts : [],
      tables: Array.isArray(m.tables) ? m.tables : [],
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
  baseTemplateId?: string;
  fields: Record<string, string>;
  customSections: unknown;
  sectionOverrides: unknown;
  mediaMap?: Record<string, unknown>;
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
          ? 'Your Written Specs skeleton. Issue it onto a new document number.'
          : 'Your O&M skeleton. Issue it onto a new document number.')
    ).trim(),
    division: opts.division,
    kind,
    ownerEmail,
    createdAt: new Date().toISOString(),
    baseTemplateId: String(opts.baseTemplateId || ''),
    snapshot: {
      fields: { ...(opts.fields || {}) },
      customSections: (opts.customSections || {}) as Record<string, unknown>,
      sectionOverrides: (opts.sectionOverrides || {}) as Record<string, unknown>,
      mediaMap: stripMediaLikeBlank(opts.mediaMap),
    },
  };
  const list = readAll().filter((t) => t.id !== row.id);
  try {
    writeAll([...list, row]);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(USER_TEMPLATES_EVENT));
    }
  } catch {
    
  }
  return row;
}

export async function publishUserTemplate(row: UserTemplate): Promise<void> {
  const res = await fetch('/api/templates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(row),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || 'Template was not stored.');
  }
}

export async function refreshUserTemplatesFromServer(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const res = await fetch('/api/templates');
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    const incoming = Array.isArray(data.templates) ? data.templates : [];
    const byId = new Map(readAll().map((t) => [t.id, t]));
    incoming.forEach((raw: Record<string, unknown>) => {
      const next = asTemplate(raw);
      if (!next) return;
      byId.set(next.id, next);
    });
    writeAll([...byId.values()]);
    window.dispatchEvent(new Event(USER_TEMPLATES_EVENT));
  } catch {
    
  }
}

export function subscribeUserTemplates(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = () => onChange();
  window.addEventListener(USER_TEMPLATES_EVENT, handler);
  void refreshUserTemplatesFromServer();
  return () => window.removeEventListener(USER_TEMPLATES_EVENT, handler);
}

export async function postIssuedDraft(
  draft: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) return { ok: true };
    return { ok: false, error: data.error || 'The book was not stored.' };
  } catch {
    return { ok: false, error: 'The server did not answer.' };
  }
}

export function deleteUserTemplate(id: string, ownerEmail: string): void {
  const email = (ownerEmail || '').trim().toLowerCase();
  writeAll(readAll().filter((t) => !(t.id === id && t.ownerEmail.toLowerCase() === email)));
}

export function seedDraftFromUserTemplate(
  documentNumber: string,
  ctx: Record<string, unknown>,
  template: UserTemplate
): Record<string, unknown> {
  const snap = template.snapshot || {
    fields: {},
    customSections: {},
    sectionOverrides: {},
    mediaMap: {},
  };
  const draft = {
    documentNumber,
    // A book seeded from a template is new: it never starts as a Master.
    ctx: withoutManualStatus(ctx),
    fields: { ...(snap.fields || {}) },
    customSections: snap.customSections || {},
    mediaMap: snap.mediaMap || {},
    cover: {},
    revisionRows: [],
    sectionOverrides: snap.sectionOverrides || { hidden: [], titles: {}, numbers: {} },
    status: 'draft',
    savedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    localStorage.setItem('mci_om_draft_' + documentNumber, JSON.stringify(draft));
  }
  return draft;
}
