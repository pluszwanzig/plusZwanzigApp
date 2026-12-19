import { describe, expect, it } from 'vitest';
import { pickedDate, pickedTime, toPickerDate } from './picker-date';

describe('picker-date', () => {
  it('returns day and time unchanged', () => {
    const d = toPickerDate('2026-12-19', '06:19');
    expect(pickedDate(d)).toBe('2026-12-19');
    expect(pickedTime(d)).toBe('06:19');
  });

  it('survives month and year boundaries and Feb 29', () => {
    for (const day of ['2026-01-01', '2026-12-31', '2028-02-29', '2026-03-29', '2026-10-25']) {
      expect(pickedDate(toPickerDate(day))).toBe(day);
    }
  });

  it('uses midday without a time, so no DST edge shifts the day', () => {
    expect(pickedTime(toPickerDate('2026-03-29'))).toBe('12:00');
  });

  it('counter-check: a different day stays a different day', () => {
    expect(pickedDate(toPickerDate('2026-12-19'))).not.toBe('2026-12-20');
  });
});
