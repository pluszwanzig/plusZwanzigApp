import { berlinToIso } from '@pluszwanzig/domain';
import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatAmount,
  formatBytes,
  formatPrice,
  isoToLocal,
  parseGermanDate,
  parseGermanDateTime,
  parsePrice,
  parseTime,
  setFormatLanguage,
} from './format';

describe('display', () => {
  it('formats date, time and price', () => {
    expect(formatDate('2026-12-19')).toBe('19.12.2026');
    expect(formatDateTime('2026-12-20T10:00')).toBe('20.12.2026 10:00');
    expect(formatPrice(2799)).toBe('27,99 €');
    expect(formatPrice(5)).toBe('0,05 €');
    expect(formatBytes(512)).toBe('512 Byte');
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(formatBytes(3_456_789)).toBe('3,3 MB');
  });
});

describe('input', () => {
  it('parses German dates, times and prices and rejects nonsense', () => {
    expect(parseGermanDate('9.3.2027')).toBe('2027-03-09');
    expect(parseGermanDate('29.02.2027')).toBeNull();
    expect(parseTime('6:19')).toBe('06:19');
    expect(parseTime('24:00')).toBeNull();
    expect(parseGermanDateTime('20.12.2026 10:00')).toBe('2026-12-20T10:00');
    expect(parsePrice('27,99 €')).toBe(2799);
    expect(parsePrice('27,9')).toBe(2790);
    expect(parsePrice('abc')).toBeNull();
  });
});

describe('storage format', () => {
  it('wall-clock time → ISO with offset → wall-clock time, in winter and summer', () => {
    for (const dt of ['2026-12-19T06:19', '2027-07-01T23:59', '2026-10-25T02:30']) {
      expect(isoToLocal(berlinToIso(dt))).toBe(dt);
    }
  });
});

describe('English formats', () => {
  it('formats dates, prices and sizes in English, and German stays the default', () => {
    expect(formatDate('2026-12-09', 'en')).toBe('9 Dec 2026');
    expect(formatDayMonth('2026-01-19', 'en')).toBe('19 Jan');
    expect(formatPrice(2799, 'en')).toBe('€27.99');
    expect(formatAmount(2799, 'en')).toBe('27.99');
    expect(formatAmount(2799)).toBe('27,99');
    setFormatLanguage('en');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatDate('2026-12-19')).toBe('19 Dec 2026');
    setFormatLanguage('de');
    expect(formatDate('2026-12-19')).toBe('19.12.2026');
    expect(parsePrice('27.99')).toBe(2799);
  });
});
