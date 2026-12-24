import { defineConfig } from 'vitest/config';

// Separate from vite.config.js: the engine tests need neither React nor the service worker.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    testTimeout: 20_000,
  },
});
