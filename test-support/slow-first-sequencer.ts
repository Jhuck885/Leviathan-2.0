import { relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * Seconds each of the slowest test files took on the GitHub runner (the most seen across recent CI
 * runs, Nov 24-25 2026). Files missing here (or from the run) keep Vitest's own order after these.
 *
 * Why: the runner keeps no Vitest cache, so Vitest orders files by size, largest first. The print
 * freeze is a small file with the longest run (3-4.5 min), so it always started last and ran alone at
 * the end while the other worker sat idle. Starting the longest files first lets the two workers
 * finish together. Order only: every file and every test still runs.
 */
export const CI_FILE_SECONDS: Record<string, number> = {
  'src/__tests__/builder-print-freeze.test.ts': 272,
  'src/__tests__/print-customs-before-l1.test.ts': 250,
  'src/__tests__/om-delete-keeps-customs.test.ts': 201,
  'src/__tests__/om-builder-save-wiring.test.ts': 194,
  'src/__tests__/print-demote-stays-in-chapter.test.ts': 138,
  'src/__tests__/om-major-delete-steps-invariant.test.ts': 89,
  'src/__tests__/om-restore-removed-own.test.ts': 72,
  'src/__tests__/om-major-delete-customs.test.ts': 63,
  'src/__tests__/om-major-delete-confirm-print.test.ts': 57,
  'src/__tests__/om-major-delete-hides-added.test.ts': 46,
  'src/__tests__/om-major-bar-delete.test.ts': 45,
  'src/__tests__/om-ro-inline-insert.test.ts': 22,
  'src/__tests__/header-logo-matches-cover.test.ts': 19,
  'src/__tests__/om-section-orientation.test.ts': 17,
  'src/__tests__/om-landscape-preview-parity.test.ts': 17,
  'src/__tests__/om-solo-page-break.test.ts': 16,
  'src/__tests__/dashboard-change-number.test.ts': 16,
  'src/__tests__/password-reset.test.ts': 15,
  'src/__tests__/om-page-before-title.test.ts': 13,
  'src/__tests__/om-legend-1-3-followups.test.ts': 13,
};

export default class SlowFirstSequencer extends BaseSequencer {
  async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const base = await super.sort(files);
    const root = this.ctx.config.root;
    const secs = (f: TestSpecification) => CI_FILE_SECONDS[relative(root, f.moduleId).split('\\').join('/')] ?? 0;
    // Array.prototype.sort is stable: unlisted files (0) keep Vitest's order.
    return [...base].sort((a, b) => secs(b) - secs(a));
  }
}
