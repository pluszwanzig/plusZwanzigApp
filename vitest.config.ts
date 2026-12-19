import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests of the app layer (use cases, pure helpers). Packages test themselves.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Only imported by drizzle's driver; the DB tests use node:sqlite (src/infra/db/testing).
      'better-sqlite3': fileURLToPath(
        new URL('./src/infra/db/testing/better-sqlite3-stub.ts', import.meta.url),
      ),
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    // Let vite process drizzle so the better-sqlite3 alias above applies inside its driver.
    server: { deps: { inline: ['drizzle-orm'] } },
  },
});
