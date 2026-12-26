import { defineConfig } from 'vitest/config';

// A relative base lets the same build work on GitHub Pages and locally.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1_200 },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 15000 },
});
