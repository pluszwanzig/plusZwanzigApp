/** Small text helpers for journeys, shared by several screens. */
import { berlinToUtc, utcToBerlin, type ReleaseReason } from '@pluszwanzig/domain';
import { isoToLocal } from '@/lib/format';
import { i18n, t, tGerman } from '@/i18n';
import type { JourneyListItem } from '@/usecases/journeys';

export function delayLine(j: Pick<JourneyListItem, 'delay'>): string | null {
  if (!j.delay) return null;
  return j.delay.kind === 'cancelled'
    ? t('list.lineCancelled')
    : t('list.lineDelay', { minutes: j.delay.minutes });
}

/** Reason as written on the proof page: always German (read by Deutsche Bahn staff). */
export const reasonFactual = (r: ReleaseReason): string => tGerman(`control.proof.reasons.${r}`);
/** Reason in the app language (detail screen). */
export const reasonText = (r: ReleaseReason): string => t(`control.proof.reasons.${r}`);
export const reasonBecause = (r: ReleaseReason): string => t(`release.because.${r}`);

/** Message for a refused status change (domain error code). */
export const statusError = (code: string): string =>
  i18n.exists(`errors.${code}`) ? t(`errors.${code}` as 'errors.not-found') : code;

export function discountLabel(d: string): string {
  const m = /^BC(\d+)/.exec(d);
  return m ? t('review.bahncard', { n: m[1]! }) : d;
}

/** Planned arrival (ISO) plus delay → expected arrival as wall-clock time. */
export function expectedArrival(plannedIso: string, minutes: number): string {
  return utcToBerlin(berlinToUtc(isoToLocal(plannedIso)) + minutes * 60_000);
}
