/**
 * Calendar dates and times in Europe/Berlin, without depending on Intl or a time zone library.
 * Based on the EU daylight saving rule: from 01:00 UTC on the last Sunday in March
 * to 01:00 UTC on the last Sunday in October it is UTC+2, otherwise UTC+1.
 */

/** Calendar date, e.g. "2026-12-19". */
export type LocalDate = string;
/** Wall-clock time in Berlin, e.g. "2026-12-19T06:19". */
export type LocalDateTime = string;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

function parts(date: LocalDate): [number, number, number] {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid date: ${date}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw new Error(`Invalid date: ${date}`);
  }
  return [y, mo, d];
}

export function isLocalDate(s: string): boolean {
  try {
    parts(s);
    return true;
  } catch {
    return false;
  }
}

export function localDate(y: number, month: number, day: number): LocalDate {
  const s = `${pad(y, 4)}-${pad(month)}-${pad(day)}`;
  parts(s);
  return s;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = parts(date);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return localDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Same calendar day n years later; 29.02. becomes 01.03. in non-leap years. */
export function addYears(date: LocalDate, years: number): LocalDate {
  const [y, m, d] = parts(date);
  const t = new Date(Date.UTC(y + years, m - 1, d));
  return localDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function dateOf(dt: LocalDateTime): LocalDate {
  if (!DATETIME_RE.test(dt)) throw new Error(`Invalid date-time: ${dt}`);
  return dt.slice(0, 10);
}

export function localDateTime(date: LocalDate, hhmm: string): LocalDateTime {
  parts(date);
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new Error(`Invalid time: ${hhmm}`);
  return `${date}T${pad(Number(m[1]))}:${m[2]}`;
}

/** Minutes since midnight as "HH:MM". Does not allow 1440 (= 24:00, end of day). */
export function minutesToHhmm(min: number): string {
  if (!Number.isInteger(min) || min < 0 || min >= 1440) throw new Error(`Invalid minutes: ${min}`);
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

/** Last Sunday of a month as a UTC day. */
function lastSunday(year: number, month: number): number {
  const last = new Date(Date.UTC(year, month, 0)); // month is 1-based, day 0 = last day of the month
  return last.getUTCDate() - last.getUTCDay();
}

/** Offset of Berlin from UTC in minutes (60 or 120) for a UTC instant. */
export function berlinOffsetMinutes(utcMillis: number): number {
  const y = new Date(utcMillis).getUTCFullYear();
  const start = Date.UTC(y, 2, lastSunday(y, 3), 1);
  const end = Date.UTC(y, 9, lastSunday(y, 10), 1);
  return utcMillis >= start && utcMillis < end ? 120 : 60;
}

export function utcToBerlin(utcMillis: number): LocalDateTime {
  const t = new Date(utcMillis + berlinOffsetMinutes(utcMillis) * 60_000);
  return `${localDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

function wallToUtcGuess(dt: LocalDateTime): number {
  const m = DATETIME_RE.exec(dt);
  if (!m) throw new Error(`Invalid date-time: ${dt}`);
  parts(dt.slice(0, 10));
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}

/**
 * Berlin wall-clock time as UTC milliseconds.
 * In the repeated hour in October the earlier one (summer time) wins, in the missing hour in March the later one.
 */
export function berlinToUtc(dt: LocalDateTime): number {
  const wall = wallToUtcGuess(dt);
  const summer = wall - 120 * 60_000;
  if (berlinOffsetMinutes(summer) === 120) return summer;
  const winter = wall - 60 * 60_000;
  if (berlinOffsetMinutes(winter) === 60) return winter;
  return summer + 60 * 60_000; // missing hour: move forward to summer time
}

/** ISO text with offset, e.g. "2026-12-19T06:19:00+01:00". */
export function berlinToIso(dt: LocalDateTime): string {
  const utc = berlinToUtc(dt);
  const off = berlinOffsetMinutes(utc);
  const local = utcToBerlin(utc);
  return `${local}:00+${pad(off / 60)}:00`;
}
