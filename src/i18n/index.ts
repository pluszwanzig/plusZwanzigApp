/**
 * Translations (i18next). German and English; the language follows the phone unless chosen in the
 * settings. Texts live in locales/*.json with the same structure; a test keeps both files in sync.
 * Placeholders use single braces: "Train {n}".
 */
import { createInstance } from 'i18next';
import { getLocales } from 'expo-localization';
import { initReactI18next } from 'react-i18next';
import de from './locales/de.json';
import en from './locales/en.json';
import { setFormatLanguage } from '../lib/format';
import { ensurePluralRules } from './plural-rules';

export type Language = 'de' | 'en';
export type LanguagePreference = Language | 'system';

ensurePluralRules();

/** Own instance (not the global default), bound to react-i18next below. */
const i18next = createInstance();

/** German if the phone is set to German, otherwise English. */
export function systemLanguage(): Language {
  return getLocales()[0]?.languageCode === 'de' ? 'de' : 'en';
}

void i18next.use(initReactI18next).init({
  resources: { de: { translation: de }, en: { translation: en } },
  lng: systemLanguage(),
  fallbackLng: 'de',
  interpolation: { escapeValue: false, prefix: '{', suffix: '}' },
  returnNull: false,
  initAsync: false,
});

setFormatLanguage(i18next.language === 'de' ? 'de' : 'en');
i18next.on('languageChanged', (lng) => setFormatLanguage(lng === 'de' ? 'de' : 'en'));

export const i18n = i18next;

/** Translate in the current language. */
export const t = i18next.t.bind(i18next);

/**
 * Always German: the proof page is read by Deutsche Bahn staff, whatever language the phone uses.
 */
export const tGerman = i18next.getFixedT('de');

export function applyLanguage(preference: LanguagePreference): void {
  const lng = preference === 'system' ? systemLanguage() : preference;
  if (i18next.language !== lng) void i18next.changeLanguage(lng);
}

/** Current language as a BCP 47 tag for formatting. */
export const currentLanguage = (): Language => (i18next.language === 'de' ? 'de' : 'en');
