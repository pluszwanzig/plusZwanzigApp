/** Settings backed by the real database; the UI reads them live. */
import { readSetting, useSettingRows, writeSetting } from '../../infra/db/settings-repo';
import { toAppSettings, type AppSettings } from './settings';

export function useAppSettings(): AppSettings | null {
  const rows = useSettingRows();
  return rows ? toAppSettings(rows) : null;
}

export function writeAppSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): void {
  writeSetting(key, value);
}

/** Stored language preference ('system' if none). */
export const readLanguage = (): AppSettings['language'] =>
  toAppSettings({ language: readSetting('language') }).language;

/** Setup (screen 01) already seen? */
export const isSetupDone = (): boolean => readSetting('setupDone') === true;

export { type AppSettings } from './settings';
