import { describe, expect, it } from 'vitest';
import { daysLeft, isAfter, usableUntil, usableUntilEnd } from '../src/deadlines.ts';

describe('usable until', () => {
  it('is the travel date plus one year', () => {
    expect(usableUntil('2026-12-19')).toBe('2027-12-19');
    expect(usableUntilEnd('2026-12-19')).toBe('2027-12-19T23:59');
  });

  it('turns 29.02. into 01.03.', () => {
    expect(usableUntil('2028-02-29')).toBe('2029-03-01');
  });

  it('follows the setting', () => {
    expect(usableUntil('2026-12-19', 2)).toBe('2028-12-19');
    expect(() => usableUntil('2026-12-19', 0)).toThrow();
  });
});

describe('days left', () => {
  it('counts calendar days, also across the DST change', () => {
    expect(daysLeft('2026-12-14', '2027-02-03')).toBe(51);
    expect(daysLeft('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysLeft('2027-12-19', '2027-12-19')).toBe(0);
    expect(daysLeft('2027-12-20', '2027-12-19')).toBe(-1);
  });

  it('compares to the minute', () => {
    expect(isAfter('2026-12-20T10:00', '2026-12-20T10:00')).toBe(false);
    expect(isAfter('2026-12-20T10:01', '2026-12-20T10:00')).toBe(true);
  });
});
