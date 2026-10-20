import type { SectionLevel } from './om-template';

export function customHeadingBar(level: SectionLevel, brandBlue?: string): string {
  return level === 1 ? brandBlue || '#00468B' : '#111111';
}

export function customHeadingInk(level: SectionLevel, brandBlue?: string): string {
  if (level === 1) return brandBlue || '#00468B';
  return '#111111';
}
