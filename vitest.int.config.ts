import { defineConfig } from 'vitest/config';

// Integration tests against a real MongoDB (`npm run db:up` first). Each test file uses its own database.
export default defineConfig({
  test: {
    include: ['{packages,services}/*/test/**/*.int.test.ts'],
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
