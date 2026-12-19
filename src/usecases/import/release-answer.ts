/**
 * "Was the train binding lifted?" when adding a ticket whose day of travel is today or earlier.
 * Most people open the app once they know they will not take the train; for them the ticket is
 * saved as released right away. Later journeys are saved "just in case" (stored status planned).
 */
import {
  dateOf,
  release,
  type JourneyState,
  type LocalDate,
  type LocalDateTime,
  type ReleaseReason,
} from '@pluszwanzig/domain';
import type { ReviewForm } from './form';
import type { InitialStatus } from './ports';

export type ReleaseAnswer =
  { lifted: false } | { lifted: true; reason: ReleaseReason; date: LocalDate; delayMinutes: number | null };

/** The question is asked from the day of travel on; the user can still change the date in the form. */
export function asksForRelease(form: ReviewForm, today: LocalDate): boolean {
  return !!form.travelDate && form.travelDate <= today;
}

/** Possible release dates: within the printed validity and not in the future; suggestion: day of travel. */
export function releaseDateRange(
  form: ReviewForm,
  today: LocalDate,
): { min: LocalDate; max: LocalDate; suggested: LocalDate } | null {
  if (!form.travelDate || !form.validFrom || !form.validUntil) return null;
  const min = dateOf(form.validFrom);
  const until = dateOf(form.validUntil);
  const max = today < until ? today : until;
  const suggested = form.travelDate < min ? min : form.travelDate > max ? max : form.travelDate;
  return { min, max, suggested };
}

export class InvalidDelayError extends Error {
  constructor(readonly minutes: number) {
    super(`Invalid delay: ${minutes}`);
  }
}

/**
 * Status the journey is stored with. Throws TransitionError if the release date breaks the rules
 * (outside the printed validity, in the future), like a release in the detail screen would.
 */
export function initialStatus(
  form: ReviewForm,
  answer: ReleaseAnswer | null,
  now: LocalDateTime,
): InitialStatus {
  const planned: InitialStatus = {
    status: 'planned',
    releaseReason: null,
    releaseDate: null,
    evidence: null,
  };
  if (!answer?.lifted) return planned;
  const minutes = answer.delayMinutes;
  if (minutes !== null && (!Number.isInteger(minutes) || minutes < 0 || minutes > 9999)) {
    throw new InvalidDelayError(minutes);
  }
  const state: JourneyState = {
    status: 'planned',
    travelDate: form.travelDate!,
    printedValidFrom: form.validFrom!,
    printedValidUntil: form.validUntil!,
  };
  const next = release(state, { reason: answer.reason, date: answer.date, automatic: false }, now);
  const cancelled = answer.reason === 'cancelled';
  return {
    status: 'released',
    releaseReason: next.release!.reason,
    releaseDate: next.release!.date,
    evidence: minutes !== null || cancelled ? { delayMinutes: minutes, cancelled } : null,
  };
}
