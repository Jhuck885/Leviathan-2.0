import { withoutManualStatus } from './om-unnumbered';
import { writeWithRoom } from './om-local-book-cache';

export type UserTemplateDivision = 'PS' | 'TRT' | 'CP' | 'FB' | 'ENG';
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

/** Shown when this browser cannot keep the templates; they are never stored without their tables. */
export const USER_TEMPLATES_FULL_MESSAGE =
  'This browser has no room left to store your templates. Nothing was removed from them: they are still saved on the server ' +
  'and are used in full on this page, but this browser keeps no copy of them.';

// The full templates from the server when this browser could not store them: used instead of the
// stored list (which may be older) until a store succeeds.
let unstored: UserTemplate[] | null = null;
let lastStoreError = '';

/** The plain reason the templates could not be kept in this browser on the last try ('' when they were). */
export function userTemplatesStoreError(): string {
  return lastStoreError;
}

/** Keep FB/ENG (and PS/TRT/CP); unknown values still fall back to PS. */
export function coerceUserTemplateDivision(raw: unknown): UserTemplateDivision {
  const d = String(raw || '').toUpperCase();
  if (d === 'TRT' || d === 'CP' || d === 'PS' || d === 'FB' || d === 'ENG') return d;
  return 'PS';
}

function asDivision(raw: unknown): UserTemplateDivision {
  return coerceUserTemplateDivision(raw);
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
  if (unstored) return unstored;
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

// Never retried with a smaller copy: a template is stored whole, with its tables, or not at all.
function writeAll(list: UserTemplate[]): void {
  const json = JSON.stringify(list);
  const ok = writeWithRoom(localStorage, () => localStorage.setItem(KEY, json));
  if (!ok) {
    lastStoreError = USER_TEMPLATES_FULL_MESSAGE;
    throw new Error(USER_TEMPLATES_FULL_MESSAGE);
  }
  unstored = null;
  lastStoreError = '';
}

export function listUserTemplates(
  ownerEmail: string,
  division: UserTemplateDivision,
  kind: CartaDocKind = 'OMM'
): UserTemplate[] {
  const email = (ownerEmail || '').trim().toLowerCase();
  const mine = readAll().filter(
    (t) =>
      t.ownerEmail.toLowerCase() === email &&
      t.division === division &&
      (t.kind || 'OMM') === kind
  );
  // The pickers show a picked template's hint: it also says when this browser could not keep a copy.
  return lastStoreError ? mine.map((t) => ({ ...t, hint: [t.hint, lastStoreError].filter(Boolean).join(' ') })) : mine;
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
  // Throws USER_TEMPLATES_FULL_MESSAGE when this browser has no room: the caller shows it.
  writeAll([...list, row]);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(USER_TEMPLATES_EVENT));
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

/**
 * Brings this login's templates from the server into this browser. Returns '' when they are stored,
 * or the plain reason they could not be (they are then still used in full on this page).
 */
export async function refreshUserTemplatesFromServer(): Promise<string> {
  if (typeof window === 'undefined') return '';
  let merged: UserTemplate[];
  try {
    const res = await fetch('/api/templates');
    if (!res.ok) return '';
    const data = await res.json().catch(() => ({}));
    const incoming = Array.isArray(data.templates) ? data.templates : [];
    const byId = new Map(readAll().map((t) => [t.id, t]));
    incoming.forEach((raw: Record<string, unknown>) => {
      const next = asTemplate(raw);
      if (!next) return;
      byId.set(next.id, next);
    });
    merged = [...byId.values()];
  } catch {
    return '';
  }
  let error = '';
  try {
    writeAll(merged);
  } catch (err) {
    unstored = merged;
    error = err instanceof Error ? err.message : USER_TEMPLATES_FULL_MESSAGE;
  }
  window.dispatchEvent(new Event(USER_TEMPLATES_EVENT));
  return error;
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
    const json = JSON.stringify(draft);
    // No room here: the caller posts the book to the server, and the builder opens it from there.
    writeWithRoom(localStorage, () => localStorage.setItem('mci_om_draft_' + documentNumber, json), { openDoc: documentNumber });
  }
  return draft;
}
