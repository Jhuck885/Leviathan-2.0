/** Owner-only reusable O&M skeletons. Branding stays on PS / TRT. */

export type UserTemplateDivision = 'PS' | 'TRT';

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
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(list: UserTemplate[]): void {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function listUserTemplates(ownerEmail: string, division: UserTemplateDivision): UserTemplate[] {
  const email = (ownerEmail || '').trim().toLowerCase();
  return readAll().filter(
    (t) => t.ownerEmail.toLowerCase() === email && t.division === division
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
  ownerEmail: string;
  fields: Record<string, string>;
  customSections: unknown;
  sectionOverrides: unknown;
  mediaMap?: Record<string, any>;
}): UserTemplate {
  const name = String(opts.name || '').trim() || 'Untitled template';
  const ownerEmail = String(opts.ownerEmail || '').trim().toLowerCase();
  const row: UserTemplate = {
    id: 'user:' + Date.now().toString(36),
    name,
    hint: String(opts.hint || 'Your saved skeleton. Branding follows PS / TRT.').trim(),
    division: opts.division,
    ownerEmail,
    createdAt: new Date().toISOString(),
    snapshot: {
      fields: { ...(opts.fields || {}) },
      customSections: (opts.customSections || {}) as Record<string, unknown>,
      sectionOverrides: (opts.sectionOverrides || {}) as Record<string, unknown>,
      mediaMap: stripMediaLikeBlank(opts.mediaMap),
    },
  };
  writeAll([...readAll(), row]);
  return row;
}

export function deleteUserTemplate(id: string, ownerEmail: string): void {
  const email = (ownerEmail || '').trim().toLowerCase();
  writeAll(readAll().filter((t) => !(t.id === id && t.ownerEmail.toLowerCase() === email)));
}
