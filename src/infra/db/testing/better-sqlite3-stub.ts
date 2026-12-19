/** Vitest alias for `better-sqlite3`: drizzle's driver imports it, but the tests pass their own client. */
export default class Unused {
  constructor() {
    throw new Error('better-sqlite3 is not used in tests (see node-sqlite.ts)');
  }
}
