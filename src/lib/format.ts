/**
 * Display and input formats in German or English. Pure, no platform dependency; the app sets the
 * language via setFormatLanguage (src/i18n), the proof page passes 'de' explicitly.
 */
import { isLocalDate, type LocalDate, type LocalDateTime } from '@pluszwanzig/domain';

export type FormatLanguage = 'de' | 'en';

let current: FormatLanguage = 'de';

export function setFormatLanguage(lang: FormatLanguage): void {
  current = lang;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const month = (d: LocalDate) => MONTHS[Number(d.slice(5, 7)) - 1]!;
const day = (d: LocalDate) => String(Number(d.slice(8, 10)));

/** "2026-12-19" → "19.12.2026" / "19 Dec 2026" */
export function formatDate(d: LocalDate, lang: FormatLanguage = current): string {
  return lang === 'de'
    ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`
    : `${day(d)} ${month(d)} ${d.slice(0, 4)}`;
}

/** "2026-12-19" → "19.12." / "19 Dec" */
export function formatDayMonth(d: LocalDate, lang: FormatLanguage = current): string {
  return lang === 'de' ? `${d.slice(8, 10)}.${d.slice(5, 7)}.` : `${day(d)} ${month(d)}`;
}

/** "2026-12-19T06:19" → "06:19" (24-hour clock in both languages, as in timetables) */
export function formatTime(dt: LocalDateTime): string {
  return dt.slice(11, 16);
}

/** "2026-12-19T06:19" → "19.12.2026 06:19" / "19 Dec 2026 06:19" */
export function formatDateTime(dt: LocalDateTime, lang: FormatLanguage = current): string {
  return `${formatDate(dt.slice(0, 10), lang)} ${formatTime(dt)}`;
}

/** 2799 → "27,99 €" / "€27.99" */
export function formatPrice(cents: number, lang: FormatLanguage = current): string {
  const euros = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, '0');
  return lang === 'de' ? `${euros},${rest} €` : `€${euros}.${rest}`;
}

/** Amount without currency for the input field: "27,99" / "27.99" */
export function formatAmount(cents: number, lang: FormatLanguage = current): string {
  return `${Math.floor(cents / 100)}${lang === 'de' ? ',' : '.'}${String(cents % 100).padStart(2, '0')}`;
}

/** 3_456_789 → "3,3 MB" (base 1024, one decimal place from KB). */
export function formatBytes(bytes: number): string {
  const units = ['Byte', 'KB', 'MB', 'GB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  if (i === 0) return `${v} Byte`;
  const n = v.toFixed(1);
  return `${current === 'de' ? n.replace('.', ',') : n} ${units[i]}`;
}

/** "19.12.2026" → "2026-12-19", otherwise null. */
export function parseGermanDate(s: string): LocalDate | null {
  const m = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$/.exec(s);
  if (!m) return null;
  const d = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return isLocalDate(d) ? d : null;
}

/** "6:19" or "06:19" → "06:19", otherwise null. */
export function parseTime(s: string): string | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(s);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1]!.padStart(2, '0')}:${m[2]}`;
}

/** "19.12.2026 06:19" → "2026-12-19T06:19", otherwise null. */
export function parseGermanDateTime(s: string): LocalDateTime | null {
  const m = /^\s*(\S+)\s+(\S+)\s*$/.exec(s);
  if (!m) return null;
  const d = parseGermanDate(m[1]!);
  const t = parseTime(m[2]!);
  return d && t ? `${d}T${t}` : null;
}

/** "27,99" / "27,99 €" / "27" → cents, otherwise null. */
export function parsePrice(s: string): number | null {
  const m = /^\s*(\d{1,6})(?:[,.](\d{1,2}))?\s*(?:€|EUR)?\s*$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0'));
}

/** Wall-clock time from stored ISO text with offset: "2026-12-19T06:19:00+01:00" → "2026-12-19T06:19". */
export function isoToLocal(iso: string): LocalDateTime {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(iso);
  if (!m) throw new Error(`Not an ISO timestamp: ${iso}`);
  return m[1]!;
}
