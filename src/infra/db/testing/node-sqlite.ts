/**
 * Test helper: drizzle on Node's built-in SQLite (`node:sqlite`) with the app's real migrations.
 * Drizzle's better-sqlite3 driver only needs `prepare` and `transaction`; this adapter provides both,
 * so the repositories run against real SQLite without a native npm package. Never shipped in the app.
 */
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from '../schema';

type Param = null | number | bigint | string | Uint8Array;

function statement(st: StatementSync) {
  const rows = <T>(fn: () => T): T => {
    st.setReturnArrays(true);
    try {
      return fn();
    } finally {
      st.setReturnArrays(false);
    }
  };
  return {
    run: (...p: Param[]) => st.run(...p),
    all: (...p: Param[]) => st.all(...p),
    get: (...p: Param[]) => st.get(...p),
    raw: () => ({
      all: (...p: Param[]) => rows(() => st.all(...p)),
      get: (...p: Param[]) => rows(() => st.get(...p)),
    }),
  };
}

export function createTestDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const client = {
    prepare: (sql: string) => statement(sqlite.prepare(sql)),
    transaction: <T>(fn: (tx: unknown) => T) => {
      const run = (mode: string) => (tx: unknown) => {
        sqlite.exec(`BEGIN ${mode}`);
        try {
          const result = fn(tx);
          sqlite.exec('COMMIT');
          return result;
        } catch (e) {
          sqlite.exec('ROLLBACK');
          throw e;
        }
      };
      return { deferred: run('DEFERRED'), immediate: run('IMMEDIATE'), exclusive: run('EXCLUSIVE') };
    },
  };
  // Duck-typed better-sqlite3 client (see above).
  const db = drizzle(client as never, { schema });
  migrate(db, { migrationsFolder: new URL('../../../../drizzle', import.meta.url).pathname });
  return { db, sqlite };
}
