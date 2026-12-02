import { describe, expect, it } from 'vitest';
import { planColumnFit } from '../lib/om-print-col-fit';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('planColumnFit', () => {
  it('leaves a table alone when every longest word fits', () => {
    expect(planColumnFit({ widths: [100, 100], word: [40, 80], room: [84, 84] })).toBeNull();
  });

  it('widens a short column by its shortfall, taken from the others in proportion to their spare room', () => {
    const plan = planColumnFit({ widths: [70, 100, 100], word: [80, 20, 60], room: [54, 84, 84] })!;
    expect(plan.short).toEqual([]);
    expect(plan.widths[0]).toBeCloseTo(97, 6);
    expect(sum(plan.widths)).toBeCloseTo(270, 6);
    // spare beyond the longest word: 63 and 23, so the first gives 63/86 of the 27px
    expect(100 - plan.widths[1]).toBeCloseTo((27 * 63) / 86, 6);
    expect(100 - plan.widths[2]).toBeCloseTo((27 * 23) / 86, 6);
    expect(plan.widths[2] - 16).toBeGreaterThanOrEqual(60 + 1 - 1e-9);
  });

  it('fits the columns with the smallest shortfall first when the table is too narrow, and reports the rest', () => {
    // shortfalls 5, 21, 41; spare 30 covers the first two fully and gives the rest to the third
    const plan = planColumnFit({ widths: [40, 40, 40, 100], word: [28, 44, 64, 53], room: [24, 24, 24, 84] })!;
    expect(plan.widths[0]).toBeCloseTo(45, 6);
    expect(plan.widths[1]).toBeCloseTo(61, 6);
    expect(plan.widths[2]).toBeCloseTo(44, 6);
    expect(plan.widths[3]).toBeCloseTo(70, 6);
    expect(plan.short).toEqual([2]);
    expect(sum(plan.widths)).toBeCloseTo(220, 6);
  });

  it('reports every short column unchanged when no column has room to give', () => {
    const plan = planColumnFit({ widths: [50, 50], word: [60, 40], room: [34, 34] })!;
    expect(plan.widths).toEqual([50, 50]);
    expect(plan.short).toEqual([0, 1]);
  });
});
