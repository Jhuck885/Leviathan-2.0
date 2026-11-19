import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Component tests render .tsx with the React 17+ JSX runtime (tsconfig keeps jsx: preserve for Next).
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['src/**/*.evidence.test.ts', 'node_modules/**'],
    reporters: ['default', './test-support/failures-as-they-happen.ts'],
  },
});
