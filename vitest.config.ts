import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: '.',
    include: ['test/*.test.ts'],
    // The server's code; the page is covered by the browser tests in test/ui instead.
    coverage: { provider: 'v8', include: ['server/**/*.ts'], reporter: ['text', 'json-summary'] },
  },
});
