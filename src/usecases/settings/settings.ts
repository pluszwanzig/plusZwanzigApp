/**
 * App settings with defaults (pure, no database). The deadlines (one year usable, "expires soon"
 * 30 days before) are fixed in the domain, not settings.
 */
export interface AppSettings {
  setupDone: boolean;
  /** 'system' follows the phone. */
  language: 'system' | 'de' | 'en';
}

export function toAppSettings(rows: Record<string, unknown>): AppSettings {
  return {
    setupDone: rows.setupDone === true,
    language: rows.language === 'de' || rows.language === 'en' ? rows.language : 'system',
  };
}
