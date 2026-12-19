import { expect, it } from 'vitest';
import { toAppSettings } from './settings';

it('applies defaults and discards invalid values', () => {
  expect(toAppSettings({})).toEqual({ setupDone: false, language: 'system' });
  expect(toAppSettings({ setupDone: true, language: 'en' })).toEqual({ setupDone: true, language: 'en' });
  expect(toAppSettings({ language: 'fr' }).language).toBe('system');
});

it('ignores leftovers of removed settings (notifications, adjustable deadlines)', () => {
  expect(toAppSettings({ reminders: true, usableYears: 3, soonDays: 90 })).toEqual({
    setupDone: false,
    language: 'system',
  });
});
