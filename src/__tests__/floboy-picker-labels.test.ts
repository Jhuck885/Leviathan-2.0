import { describe, expect, it } from 'vitest';
import { masterPickerLabel, shortMasterId } from '@/lib/om-master-picker-label';
import { PS_OM_TEMPLATES } from '@/lib/om-ps-templates';

describe('masterPickerLabel uniqueness (SG Should 2)', () => {
  it('leaves a unique name alone', () => {
    const peers = [
      { name: 'A', publishedOn: '2026-10-01', id: 'm1' },
      { name: 'B', publishedOn: '2026-10-01', id: 'm2' },
    ];
    expect(masterPickerLabel(peers[0], peers)).toBe('A');
  });

  it('appends published date when names collide on different days', () => {
    const peers = [
      { name: 'Same', publishedOn: '2026-10-01', id: 'm1' },
      { name: 'Same', publishedOn: '2026-10-15', id: 'm2' },
    ];
    expect(masterPickerLabel(peers[0], peers)).toBe('Same · 2026-10-01');
    expect(masterPickerLabel(peers[1], peers)).toBe('Same · 2026-10-15');
  });

  it('same name + same publishedOn day → short id suffix', () => {
    const peers = [
      { name: 'Dup', publishedOn: '2026-10-01', id: 'UNNUMBERED-aaaaaa000001' },
      { name: 'Dup', publishedOn: '2026-10-01', id: 'UNNUMBERED-bbbbbb000002' },
    ];
    expect(masterPickerLabel(peers[0], peers)).toBe('Dup · 2026-10-01 · 000001');
    expect(masterPickerLabel(peers[1], peers)).toBe('Dup · 2026-10-01 · 000002');
    expect(masterPickerLabel(peers[0], peers)).not.toBe(masterPickerLabel(peers[1], peers));
  });

  it('same name + both empty publishedOn → short id suffix', () => {
    const peers = [
      { name: 'Empty', publishedOn: '', id: 'master-alpha1' },
      { name: 'Empty', publishedOn: '', id: 'master-beta22' },
    ];
    const a = masterPickerLabel(peers[0], peers);
    const b = masterPickerLabel(peers[1], peers);
    expect(a).toBe(`Empty · ${shortMasterId(peers[0].id)}`);
    expect(b).toBe(`Empty · ${shortMasterId(peers[1].id)}`);
    expect(a).not.toBe(b);
  });

  it('three-way: two same-day + one other day — only same-day pair gets id', () => {
    const peers = [
      { name: 'Trio', publishedOn: '2026-09-01', id: 'id-aaa111' },
      { name: 'Trio', publishedOn: '2026-09-01', id: 'id-bbb222' },
      { name: 'Trio', publishedOn: '2026-10-15', id: 'id-ccc333' },
    ];
    expect(masterPickerLabel(peers[0], peers)).toBe(`Trio · 2026-09-01 · ${shortMasterId(peers[0].id)}`);
    expect(masterPickerLabel(peers[1], peers)).toBe(`Trio · 2026-09-01 · ${shortMasterId(peers[1].id)}`);
    expect(masterPickerLabel(peers[2], peers)).toBe('Trio · 2026-10-15');
    const labels = peers.map((p) => masterPickerLabel(p, peers));
    expect(new Set(labels).size).toBe(3);
  });

  it('three-way all empty publishedOn — all three unique via id', () => {
    const peers = [
      { name: 'E', id: 'x000001' },
      { name: 'E', id: 'x000002' },
      { name: 'E', publishedOn: '', id: 'x000003' },
    ];
    const labels = peers.map((p) => masterPickerLabel(p, peers));
    expect(new Set(labels).size).toBe(3);
    for (const [i, lab] of labels.entries()) {
      expect(lab).toBe(`E · ${shortMasterId(peers[i].id)}`);
    }
  });

  it('mixed empty + dated: bases differ so empty stays bare and dated keeps date', () => {
    const peers = [
      { name: 'X', publishedOn: '', id: 'id-empty1' },
      { name: 'X', publishedOn: '2026-10-01', id: 'id-dated1' },
    ];
    expect(masterPickerLabel(peers[0], peers)).toBe('X');
    expect(masterPickerLabel(peers[1], peers)).toBe('X · 2026-10-01');
  });
});

describe('PS WTP picker label (Designer Should)', () => {
  it('uses PS · prefix like sibling built-ins (data label, not group move)', () => {
    const wtp = PS_OM_TEMPLATES.find((t) => t.id === 'ps-wtp');
    expect(wtp?.label).toBe('PS · Flowtronex · O&M · WTP');
    expect(wtp?.label.startsWith('PS ·')).toBe(true);
    for (const t of PS_OM_TEMPLATES) {
      expect(t.label.startsWith('PS ·')).toBe(true);
    }
  });
});
