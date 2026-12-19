/**
 * Conversion between stored local times ("2026-12-19", "06:19") and the `Date` of the system picker.
 * The picker works in the device time zone; both directions use device time,
 * so day and time come back unchanged, whatever time zone is set.
 */
import type { LocalDate } from '@pluszwanzig/domain';

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12-19" plus optional "06:19" → Date in device time. */
export function toPickerDate(date: LocalDate, time = '12:00'): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, min] = time.split(':').map(Number) as [number, number];
  return new Date(y, m - 1, d, h, min);
}

/** Date in device time → "2026-12-19". */
export function pickedDate(d: Date): LocalDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Date in device time → "06:19". */
export function pickedTime(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
