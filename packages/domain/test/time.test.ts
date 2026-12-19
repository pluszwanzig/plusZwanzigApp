import { describe, expect, it } from 'vitest';
import {
  addDays,
  addYears,
  berlinOffsetMinutes,
  berlinToIso,
  berlinToUtc,
  isLocalDate,
  localDateTime,
  minutesToHhmm,
  utcToBerlin,
} from '../src/time.ts';

describe('calendar', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-12-07', 12)).toBe('2026-12-19');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('turns 29.02. into 01.03. in the following year', () => {
    expect(addYears('2028-02-29', 1)).toBe('2029-03-01');
    expect(addYears('2028-02-29', 4)).toBe('2032-02-29');
    expect(addYears('2026-12-19', 1)).toBe('2027-12-19');
  });

  it('rejects invalid dates', () => {
    expect(isLocalDate('2027-02-29')).toBe(false);
    expect(isLocalDate('2026-13-01')).toBe(false);
    expect(isLocalDate('19.12.2026')).toBe(false);
    expect(() => localDateTime('2026-12-19', '24:00')).toThrow();
    expect(() => minutesToHhmm(1440)).toThrow();
    expect(minutesToHhmm(379)).toBe('06:19');
  });
});

describe('Europe/Berlin', () => {
  it('knows winter and summer time', () => {
    expect(berlinOffsetMinutes(Date.UTC(2026, 11, 19, 5, 19))).toBe(60);
    expect(berlinOffsetMinutes(Date.UTC(2026, 6, 1, 12))).toBe(120);
  });

  it('switches on the last Sunday in March and October at 01:00 UTC', () => {
    // 2026: 29 March and 25 October
    expect(berlinOffsetMinutes(Date.UTC(2026, 2, 29, 0, 59))).toBe(60);
    expect(berlinOffsetMinutes(Date.UTC(2026, 2, 29, 1, 0))).toBe(120);
    expect(berlinOffsetMinutes(Date.UTC(2026, 9, 25, 0, 59))).toBe(120);
    expect(berlinOffsetMinutes(Date.UTC(2026, 9, 25, 1, 0))).toBe(60);
  });

  it('converts UTC to Berlin time and back', () => {
    expect(utcToBerlin(Date.UTC(2026, 11, 7, 8, 31))).toBe('2026-12-07T09:31');
    expect(utcToBerlin(Date.UTC(2026, 6, 1, 22, 30))).toBe('2026-07-02T00:30');
    expect(berlinToUtc('2026-12-19T06:19')).toBe(Date.UTC(2026, 11, 19, 5, 19));
    expect(berlinToIso('2026-12-19T06:19')).toBe('2026-12-19T06:19:00+01:00');
    expect(berlinToIso('2026-07-01T10:00')).toBe('2026-07-01T10:00:00+02:00');
  });

  it('resolves the repeated and the missing hour unambiguously', () => {
    expect(berlinToIso('2026-10-25T02:30')).toBe('2026-10-25T02:30:00+02:00');
    expect(berlinToIso('2026-03-29T02:30')).toBe('2026-03-29T03:30:00+02:00');
  });
});
