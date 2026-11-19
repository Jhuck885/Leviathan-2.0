import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { CHROME_PRINT_TESTS, chromePrintMode } from './test-support/chrome-print-tests';

// On CI the Chrome print tests run apart (npm run test:chrome); see test-support/chrome-print-tests.ts.
const mode = chromePrintMode();

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Component tests render .tsx with the React 17+ JSX runtime (tsconfig keeps jsx: preserve for Next).
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    include: mode === 'only' ? CHROME_PRINT_TESTS : ['src/**/*.test.ts'],
    exclude: ['src/**/*.evidence.test.ts', 'node_modules/**', ...(mode === 'without' ? CHROME_PRINT_TESTS : [])],
    reporters: ['default', './test-support/failures-as-they-happen.ts'],
  },
});
