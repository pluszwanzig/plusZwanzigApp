import { addYears, type LocalDate, type LocalDateTime } from './time.ts';

/** One year from the travel date, as the DB passenger rights FAQ states. Fixed, not a setting. */
export const USABLE_YEARS = 1;

/** "Usable until": travel date plus n years; 29.02. becomes 01.03. */
export function usableUntil(travelDate: LocalDate, years: number = USABLE_YEARS): LocalDate {
  if (!Number.isInteger(years) || years < 1) throw new Error(`Invalid period: ${years} years`);
  return addYears(travelDate, years);
}

/** Last usable moment: 23:59 (Berlin) on the "usable until" day. */
export function usableUntilEnd(travelDate: LocalDate, years: number = USABLE_YEARS): LocalDateTime {
  return `${usableUntil(travelDate, years)}T23:59`;
}

/** Whole calendar days from today to the "usable until" day; 0 on the last day, negative afterwards. */
export function daysLeft(today: LocalDate, until: LocalDate): number {
  const ms = Date.parse(`${until}T00:00Z`) - Date.parse(`${today}T00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** True if `now` is after `end` (both Berlin wall-clock time, to the minute). */
export function isAfter(now: LocalDateTime, end: LocalDateTime): boolean {
  return now > end;
}
