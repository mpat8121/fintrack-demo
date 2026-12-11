import { defineConfig } from 'vitest/config';

// Unit tests: pure logic, no database. `npm test`
// Integration tests (*.int.test.ts) need local Mongo and run via `npm run test:int` (vitest.int.config.ts).
export default defineConfig({
  test: {
    include: ['{packages,services,apps}/*/test/**/*.test.ts'],
    exclude: ['**/*.int.test.ts', '**/node_modules/**'],
  },
});
