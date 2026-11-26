import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { CHROME_PRINT_TESTS, chromePrintMode } from './test-support/chrome-print-tests';
import SlowFirstSequencer from './test-support/slow-first-sequencer';

// On CI the Chrome print tests run apart (npm run test:chrome); see test-support/chrome-print-tests.ts.
const mode = chromePrintMode();

// The CI runner has 2 CPUs and Vitest leaves one free by default, so every file ran one after another
// (about 13 min of a 15 min job, before Build). Use both. jsdom renders that take ~1 s here take ~5 s
// there, so the per-test time limit is longer on CI; no assertion changes.
const onCi = !!process.env.CI;

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Component tests render .tsx with the React 17+ JSX runtime (tsconfig keeps jsx: preserve for Next).
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    include: mode === 'only' ? CHROME_PRINT_TESTS : ['src/**/*.test.ts'],
    exclude: ['src/**/*.evidence.test.ts', 'node_modules/**', ...(mode === 'without' ? CHROME_PRINT_TESTS : [])],
    reporters: ['default', './test-support/failures-as-they-happen.ts'],
    // Longest files first, so the two CI workers finish together (test-support/slow-first-sequencer.ts).
    sequence: { sequencer: SlowFirstSequencer },
    ...(onCi ? { maxWorkers: 2, testTimeout: 30_000 } : {}),
  },
});
