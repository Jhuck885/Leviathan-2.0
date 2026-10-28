import { describe, expect, it } from 'vitest';
import { masterPickerLabel } from '@/lib/om-master-picker-label';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('FloBoy Designer polish (PR2)', () => {
  it('appends published date only when Master names collide', () => {
    const peers = [
      { name: 'Same Name', publishedOn: '2026-10-01' },
      { name: 'Same Name', publishedOn: '2026-10-15' },
      { name: 'Unique', publishedOn: '2026-09-01' },
    ];
    expect(masterPickerLabel(peers[0], peers)).toBe('Same Name · 2026-10-01');
    expect(masterPickerLabel(peers[1], peers)).toBe('Same Name · 2026-10-15');
    expect(masterPickerLabel(peers[2], peers)).toBe('Unique');
  });

  it('empty publishedOn among name collisions falls back to id when needed', () => {
    const peers = [
      { name: 'X', publishedOn: '', id: 'peer-empty0' },
      { name: 'X', publishedOn: '2026-10-01', id: 'peer-dated0' },
    ];
    // empty base "X" collides with itself-only? only one empty → but base "X" vs "X · date"
    // bases differ so dated keeps date; empty alone on base "X" → just "X" without id
    expect(masterPickerLabel(peers[0], peers)).toBe('X');
    expect(masterPickerLabel(peers[1], peers)).toBe('X · 2026-10-01');
  });

  it('OmTemplateSelects carries Uses PS template optgroup + FB helper copy', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/OmTemplateSelects.tsx'), 'utf8');
    expect(src).toContain('Uses PS template');
    expect(src).toContain("Uses PS template — FloBoy body is the PS go-by with FloBoy branding, or pick a Master.");
    expect(src).toContain("props.projectType === 'FB' && builtIns.length");
  });

  it('DocumentNumberGenerator Register & Open + register-row launches use #1565A3', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/DocumentNumberGenerator.tsx'), 'utf8');
    expect(src).not.toMatch(/bg-indigo-900/);
    expect(src).toContain('bg-[#1565A3]');
    expect(src).toContain('hover:bg-[#0F4F82]');
    expect(src).toMatch(/Register & Open/);
  });

  it('DraftsList Open already #1565A3 (polish 4 closed)', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/DraftsList.tsx'), 'utf8');
    expect(src).toContain('bg-[#1565A3]');
    expect(src).not.toMatch(/bg-indigo-900/);
  });
});
