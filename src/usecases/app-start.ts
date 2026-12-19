import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import migrations from '../../drizzle/migrations';
import { db } from '../infra/db/client';
import { booking } from '../infra/db/schema';
import { writeSetting } from '../infra/db/settings-repo';
import { isSetupDone } from './settings';

export type AppStartState = { state: 'loading' } | { state: 'ready' } | { state: 'error'; message: string };

/** Migrates the database to the latest version on startup. */
export function useAppStart(): AppStartState {
  const { success, error } = useMigrations(db, migrations);
  if (error) return { state: 'error', message: error.message };
  return success ? { state: 'ready' } : { state: 'loading' };
}

/**
 * Show setup? Only on the very first start. Users who already have tickets (app installed before M6)
 * skip it.
 */
export function needsSetup(): boolean {
  if (isSetupDone()) return false;
  if (db.select({ id: booking.id }).from(booking).limit(1).get()) {
    writeSetting('setupDone', true);
    return false;
  }
  return true;
}
