// The default revision row prints today's date (defaultRevisionRows), so a manual's export HTML
// changes every day. Hashes taken from main were built on 10.19.2026; build the HTML with the
// clock pinned to that day, at local noon so the printed date is the same in every time zone.
import { vi } from 'vitest';

export const REVISION_DATE = new Date(2026, 9, 19, 12, 0, 0);

export function atRevisionDate<T>(build: () => T): T {
  const wasFake = vi.isFakeTimers();
  const before = new Date();
  if (!wasFake) vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(REVISION_DATE);
  try {
    return build();
  } finally {
    if (wasFake) vi.setSystemTime(before);
    else vi.useRealTimers();
  }
}
