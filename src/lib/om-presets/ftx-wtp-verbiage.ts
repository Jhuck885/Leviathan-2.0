import snap from './ftx-wtp-soledad.json';


export const WTP_FIELDS: Record<string, string> = snap.fields;

export const WTP_HIDDEN: string[] = snap.hidden;

export const WTP_TITLES: Record<string, string> = snap.titles;

export function applyWtpVerbiage(fields: Record<string, string>): Record<string, string> {
  const next = { ...fields };
  for (const [id, text] of Object.entries(WTP_FIELDS)) {
    if (String(text || '').trim()) next[id] = text;
  }
  return next;
}