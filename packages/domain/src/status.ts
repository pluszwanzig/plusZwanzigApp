import { USABLE_YEARS, isAfter, usableUntil, usableUntilEnd } from './deadlines.ts';
import { dateOf, type LocalDate, type LocalDateTime } from './time.ts';

/**
 * Status machine of a journey.
 *
 * Only "planned", "train binding released" and "redeemed" are stored.
 * "Expired" follows from the date:
 *   Planned      → expired after the end of the printed validity
 *   Released     → expired after "usable until" 23:59
 *
 * Transitions by the user or the app:
 *   Planned → Released (release), Released → Planned (undoRelease),
 *   Planned | Released → Redeemed (redeem), Redeemed → previous status (undoRedeem).
 */

export type StoredStatus = 'planned' | 'released' | 'redeemed';
export type Status = StoredStatus | 'expired';

/** Reasons from screen 06. */
export const RELEASE_REASONS = [
  'delay20',
  'cancelled',
  'missedConnection',
  'earlyDeparture',
  'goodwill',
  'other',
] as const;
export type ReleaseReason = (typeof RELEASE_REASONS)[number];

export interface Release {
  reason: ReleaseReason;
  date: LocalDate;
  /** Set by the app after an API lookup. */
  automatic: boolean;
}

export interface JourneyState {
  status: StoredStatus;
  travelDate: LocalDate;
  printedValidFrom: LocalDateTime;
  printedValidUntil: LocalDateTime;
  release?: Release;
  redeemed?: { date: LocalDate; previous: 'planned' | 'released' };
}

export type TransitionErrorCode =
  | 'not-planned'
  | 'not-released'
  | 'not-redeemed'
  | 'already-redeemed'
  | 'date-in-future'
  | 'date-outside-validity';

export class TransitionError extends Error {
  constructor(readonly code: TransitionErrorCode) {
    super(`Status change not allowed: ${code}`);
    this.name = 'TransitionError';
  }
}

/** End of usability in the current status; none when redeemed. */
export function expiresAt(j: JourneyState, years: number = USABLE_YEARS): LocalDateTime | undefined {
  if (j.status === 'planned') return j.printedValidUntil;
  if (j.status === 'released') return usableUntilEnd(j.travelDate, years);
  return undefined;
}

export function effectiveStatus(j: JourneyState, now: LocalDateTime, years: number = USABLE_YEARS): Status {
  const end = expiresAt(j, years);
  return end && isAfter(now, end) ? 'expired' : j.status;
}

const notInFuture = (date: LocalDate, now: LocalDateTime): void => {
  if (date > dateOf(now)) throw new TransitionError('date-in-future');
};

const within = (date: LocalDate, from: LocalDate, until: LocalDate): void => {
  if (date < from || date > until) throw new TransitionError('date-outside-validity');
};

/**
 * Planned → train binding released.
 * Also allowed retroactively; the date must lie within the printed validity.
 */
export function release(j: JourneyState, r: Release, now: LocalDateTime): JourneyState {
  if (j.status !== 'planned') throw new TransitionError('not-planned');
  within(r.date, dateOf(j.printedValidFrom), dateOf(j.printedValidUntil));
  notInFuture(r.date, now);
  return { ...j, status: 'released', release: { ...r } };
}

/** Undo: train binding released → planned. */
export function undoRelease(j: JourneyState): JourneyState {
  if (j.status !== 'released') throw new TransitionError('not-released');
  const { release: _removed, ...rest } = j;
  return { ...rest, status: 'planned' };
}

/**
 * Planned | Released → Redeemed. Also allowed retroactively
 * if the journey was valid on the redemption date.
 */
export function redeem(
  j: JourneyState,
  date: LocalDate,
  now: LocalDateTime,
  years: number = USABLE_YEARS,
): JourneyState {
  if (j.status === 'redeemed') throw new TransitionError('already-redeemed');
  const until = j.status === 'planned' ? dateOf(j.printedValidUntil) : usableUntil(j.travelDate, years);
  within(date, dateOf(j.printedValidFrom), until);
  notInFuture(date, now);
  return { ...j, status: 'redeemed', redeemed: { date, previous: j.status } };
}

/** Undo redemption: back to the status before it. */
export function undoRedeem(j: JourneyState): JourneyState {
  if (j.status !== 'redeemed' || !j.redeemed) throw new TransitionError('not-redeemed');
  const { redeemed, ...rest } = j;
  return { ...rest, status: redeemed.previous };
}
