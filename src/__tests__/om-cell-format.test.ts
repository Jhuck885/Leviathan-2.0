import { describe, expect, it } from 'vitest';
import {
  cellScope,
  cellStyleForKey,
  cellStyleState,
  cellToggleAnnouncement,
  clearCellFormatting,
  hasCellFormatting,
  setCellColor,
  toggleCellStyle,
  unclosedCellMark,
  unclosedMarkHint,
} from '@/lib/om-cell-format';
import { parseRichRuns } from '@/lib/om-rich-text';
import { contrastLabel, isLowContrast, paletteBrandForTableBlue, TEXT_PALETTES, textColorName } from '@/lib/om-text-palette';

describe('cell formatting scope', () => {
  it('is the selection when one is made, else the whole cell', () => {
    expect(cellScope('Flow rate', 0, 4)).toEqual({ selection: true, from: 0, to: 4 });
    expect(cellScope('Flow rate', 3, 3)).toEqual({ selection: false, from: 0, to: 9, caret: 3 });
  });
  it('counts visible characters, not marks', () => {
    const raw = '{b}Flow{/b} rate';
    expect(cellScope(raw, 0, raw.length)).toEqual({ selection: true, from: 0, to: 9 });
    expect(cellScope(raw, 3, 7)).toEqual({ selection: true, from: 0, to: 4 });
  });
});

describe('cell style state', () => {
  it('checks a style only when the whole scope has it', () => {
    const raw = '{b}Flow{/b} rate';
    expect(cellStyleState(raw, cellScope(raw, 0, 0)).b).toBe(false);
    expect(cellStyleState(raw, cellScope(raw, 3, 7)).b).toBe(true);
    expect(cellStyleState(raw, cellScope(raw, 0, 0)).formatted).toBe(true);
    expect(cellStyleState('plain', cellScope('plain', 0, 0)).formatted).toBe(false);
  });
  it('reports one colour, the default (null), or mixed (undefined)', () => {
    const raw = '{color:#1F58A5}Flow{/color} rate';
    expect(cellStyleState(raw, cellScope(raw, 15, 19)).color).toBe('#1F58A5');
    expect(cellStyleState(raw, cellScope(raw, 0, 0)).color).toBeUndefined();
    expect(cellStyleState('x', cellScope('x', 0, 0)).color).toBeNull();
  });
});

describe('cell commands', () => {
  it('toggles bold on a partly bold scope on for all of it, then off', () => {
    const raw = '{b}Flow{/b} rate';
    const on = toggleCellStyle(raw, cellScope(raw, 0, 0), 'b');
    expect(on.on).toBe(true);
    expect(on.text).toBe('{b}Flow rate{/b}');
    const off = toggleCellStyle(on.text, cellScope(on.text, 0, 0), 'b');
    expect(off.on).toBe(false);
    expect(off.text).toBe('Flow rate');
  });
  it('keeps the same characters selected after a command', () => {
    const next = toggleCellStyle('Flow rate', cellScope('Flow rate', 5, 9), 'i');
    expect(next.text.slice(next.start, next.end)).toBe('rate');
    expect(cellScope(next.text, next.start, next.end)).toEqual({ selection: true, from: 5, to: 9 });
  });
  it('keeps the caret where it was with no selection', () => {
    const next = toggleCellStyle('Flow rate', cellScope('Flow rate', 4, 4), 'u');
    expect(next.start).toBe(next.end);
    expect(cellScope(next.text, next.start, next.end).caret).toBe(4);
  });
  it('Default (ink) removes the colour mark and never writes a hex', () => {
    const colored = setCellColor('Flow', cellScope('Flow', 0, 0), '#1f58a5');
    expect(colored.text).toBe('{color:#1F58A5}Flow{/color}');
    const back = setCellColor(colored.text, cellScope(colored.text, 0, 0), null);
    expect(back.text).toBe('Flow');
  });
  it('Clear formatting removes b, i, u and colour (partly styled too)', () => {
    const raw = '{b}{i}Fl{/i}ow{/b} {u}ra{/u}{color:#8B1A2B}te{/color}';
    expect(clearCellFormatting(raw, cellScope(raw, 0, 0)).text).toBe('Flow rate');
  });
  it('an empty cell has nothing to format', () => {
    expect(cellStyleState('', cellScope('', 0, 0)).some).toBe(false);
    expect(toggleCellStyle('', cellScope('', 0, 0), 'b').text).toBe('');
  });
  it('a broken mark stays as text and is not treated as formatting', () => {
    expect(hasCellFormatting('{b}open')).toBe(true);
    expect(hasCellFormatting('a {x} b')).toBe(false);
  });
});

describe('cell keys and announcements', () => {
  const k = (key: string, o: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...o,
  });
  it('Ctrl/⌘ + B, I, U only', () => {
    expect(cellStyleForKey(k('b', { ctrlKey: true }))).toBe('b');
    expect(cellStyleForKey(k('I', { metaKey: true }))).toBe('i');
    expect(cellStyleForKey(k('u', { ctrlKey: true }))).toBe('u');
    expect(cellStyleForKey(k('b', { ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(cellStyleForKey(k('b'))).toBeNull();
  });
  it('announces the style, state and scope', () => {
    expect(cellToggleAnnouncement('b', true, { selection: true, from: 0, to: 1 })).toBe('Bold on, selected text');
    expect(cellToggleAnnouncement('i', false, { selection: false, from: 0, to: 1 })).toBe('Italic off, whole cell');
  });
});

describe('text palettes', () => {
  it('per brand, with the AA failures marked', () => {
    expect(TEXT_PALETTES.wet.map((s) => s.hex)).toEqual(['#111820', '#17B0E6', '#1F58A5', '#8B1A2B', '#B2B4B3']);
    expect(TEXT_PALETTES.flowtronex.map((s) => s.hex)).toEqual(['#111820', '#00468B', '#002D5B', '#8B1A2B', '#B2B4B3']);
    expect(TEXT_PALETTES.mci.map((s) => s.hex)).toEqual(['#111820', '#C41230']);
    expect(TEXT_PALETTES.floboy.map((s) => s.hex)).toEqual(['#111820', '#2E7D32']);
    const low = Object.values(TEXT_PALETTES).flat().filter((s) => isLowContrast(s.hex)).map((s) => s.name);
    expect([...new Set(low)]).toEqual(['Teal', 'Cool gray']);
  });
  it('brand from the table fill; names and contrast labels', () => {
    expect(paletteBrandForTableBlue('#1F58A5')).toBe('wet');
    expect(paletteBrandForTableBlue('#00468B')).toBe('flowtronex');
    expect(paletteBrandForTableBlue('#2E7D32')).toBe('floboy');
    expect(paletteBrandForTableBlue('#C41230')).toBe('mci');
    expect(textColorName('#1f58a5', 'wet')).toBe('Deep blue');
    expect(textColorName(null, 'wet')).toBe('Default');
    expect(textColorName('#123456', 'wet')).toBe('#123456');
    expect(contrastLabel('#17B0E6')).toMatch(/^2\.\d:1$/);
  });
});

describe('unclosed marks', () => {
  it('finds the first mark still open at the end, as print reads it', () => {
    expect(unclosedCellMark('{b}open')).toBe('b');
    expect(unclosedCellMark('a {i}x')).toBe('i');
    expect(unclosedCellMark('{u}x')).toBe('u');
    expect(unclosedCellMark('{color:#1F58A5}x')).toBe('color');
    expect(unclosedCellMark('{u}x {b}y{/b}')).toBe('u');
    expect(unclosedCellMark('{b}a{b}x{/b}')).toBe('b');
    expect(unclosedCellMark('{B}x{/b} {i}y{/I}')).toBeNull();
    expect(unclosedCellMark('{color:#1F58A5}x{/color} {b}y{/b}')).toBeNull();
    expect(unclosedCellMark('plain')).toBeNull();
    // A broken colour mark prints as text; it is not an open mark.
    expect(unclosedCellMark('{color:#zz}x')).toBeNull();
  });
  it('names the mark in the hint', () => {
    expect(unclosedMarkHint('b')).toBe('Unclosed {b}: bold runs to the end of the cell.');
    expect(unclosedMarkHint('i')).toBe('Unclosed {i}: italic runs to the end of the cell.');
    expect(unclosedMarkHint('u')).toBe('Unclosed {u}: underline runs to the end of the cell.');
    expect(unclosedMarkHint('color')).toBe('Unclosed {color}: the text color runs to the end of the cell.');
  });
  it('agrees with the print parser: the text after an unclosed mark carries it', () => {
    for (const raw of ['{b}open', 'a {i}x', '{u}x', '{color:#1F58A5}x', '{u}x {b}y{/b}']) {
      const kind = unclosedCellMark(raw)!;
      const last = parseRichRuns(raw).at(-1)!;
      expect(kind === 'color' ? last.color : last[kind]).toBeTruthy();
    }
  });
});
