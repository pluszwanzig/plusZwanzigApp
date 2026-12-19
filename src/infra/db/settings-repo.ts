import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { db } from './client';
import { setting } from './schema';

export function readSetting(key: string): unknown {
  return db
    .select()
    .from(setting)
    .all()
    .find((r) => r.key === key)?.value;
}

export function writeSetting(key: string, value: unknown): void {
  db.insert(setting).values({ key, value }).onConflictDoUpdate({ target: setting.key, set: { value } }).run();
}

/** All settings as key → value; updates live. */
export function useSettingRows(): Record<string, unknown> | null {
  const { data } = useLiveQuery(db.select().from(setting));
  return data ? Object.fromEntries(data.map((r) => [r.key, r.value])) : null;
}
