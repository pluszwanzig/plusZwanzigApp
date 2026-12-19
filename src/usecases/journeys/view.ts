/** View models for the ticket list (02) and journey detail (03). Pure, no database. */
import {
  daysLeft,
  effectiveStatus,
  expiresAt,
  isSoon,
  SOON_DAYS,
  usableUntil,
  type JourneyState,
  type LocalDate,
  type LocalDateTime,
  type ReleaseReason,
  type Status,
} from '@pluszwanzig/domain';
import { isoToLocal } from '../../lib/format';

/** A journey as it comes from the database (excerpt). */
export interface JourneyRecord {
  id: number;
  fromName: string;
  toName: string;
  travelDate: string;
  printedValidFrom: string;
  printedValidUntil: string;
  status: 'planned' | 'released' | 'redeemed';
  releaseReason: ReleaseReason | null;
  releaseDate: string | null;
  releaseAutomatic: boolean | null;
  redeemedAt: string | null;
  redeemedPrevious: 'planned' | 'released' | null;
  offer: string | null;
  travelClass: number | null;
  fromEva?: number | null;
  toEva?: number | null;
  /** Documents of the booking, for "without PDF". */
  booking?: { documents: { kind: string }[] };
  /** Evidence, for the delay chip. */
  evidence?: { delayMinutes: number | null; cancelled: boolean; recordedAt: string }[];
  legs: {
    position: number;
    category: string;
    number: string;
    departurePlanned: string | null;
    arrivalPlanned: string | null;
  }[];
}

export function journeyState(r: JourneyRecord): JourneyState {
  const s: JourneyState = {
    status: r.status,
    travelDate: r.travelDate,
    printedValidFrom: isoToLocal(r.printedValidFrom),
    printedValidUntil: isoToLocal(r.printedValidUntil),
  };
  // "Undo" clears reason and date; if they are set, the release applies.
  if (r.releaseReason && r.releaseDate) {
    s.release = { reason: r.releaseReason, date: r.releaseDate, automatic: !!r.releaseAutomatic };
  }
  if (r.status === 'redeemed' && r.redeemedAt && r.redeemedPrevious) {
    s.redeemed = { date: r.redeemedAt, previous: r.redeemedPrevious };
  }
  return s;
}

export interface JourneyListItem {
  id: number;
  from: string;
  to: string;
  /** e.g. "IC 2206"; the first train if there are changes. */
  train: string | null;
  travelDate: LocalDate;
  departure: LocalDateTime | null;
  arrival: LocalDateTime | null;
  status: Status;
  /** Start of printed validity (calendar day). */
  printedFrom: LocalDate;
  /** End of printed validity (calendar day). */
  printedUntil: LocalDate;
  printedUntilTime: LocalDateTime;
  /** Printed validity has passed. */
  printedPassed: boolean;
  /** Travel date plus deadline. */
  usableUntil: LocalDate;
  /** Days until the current usability ends. */
  daysLeft: number | null;
  /** Released and at most SOON_DAYS days left. */
  soon: boolean;
  /** Saved just in case and the day of travel has come: time to ask whether the binding was lifted. */
  due: boolean;
  /** Latest evidence with delay or cancellation. */
  delay: { kind: 'cancelled' } | { kind: 'minutes'; minutes: number } | null;
  releaseReason: ReleaseReason | null;
  releaseDate: LocalDate | null;
  redeemedAt: LocalDate | null;
  redeemedPrevious: 'planned' | 'released' | null;
  /** End of usability in the stored status (for "expired on"). */
  expiresAt: LocalDateTime | null;
  fromEva: number | null;
  toEva: number | null;
  /** Original PDF present; otherwise no control mode. */
  hasPdf: boolean;
}

function latestDelay(r: JourneyRecord): JourneyListItem['delay'] {
  const ev = [...(r.evidence ?? [])]
    .filter((e) => e.cancelled || e.delayMinutes !== null)
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
  if (!ev) return null;
  return ev.cancelled ? { kind: 'cancelled' } : { kind: 'minutes', minutes: ev.delayMinutes! };
}

export function listItem(r: JourneyRecord, now: LocalDateTime): JourneyListItem {
  const state = journeyState(r);
  const first = [...r.legs].sort((a, b) => a.position - b.position)[0];
  const end = expiresAt(state);
  const status = effectiveStatus(state, now);
  const left = end ? daysLeft(now.slice(0, 10), end.slice(0, 10)) : null;
  return {
    id: r.id,
    from: r.fromName,
    to: r.toName,
    train: first ? `${first.category} ${first.number}` : null,
    travelDate: r.travelDate,
    departure: first?.departurePlanned ? isoToLocal(first.departurePlanned) : null,
    arrival: first?.arrivalPlanned ? isoToLocal(first.arrivalPlanned) : null,
    status,
    printedFrom: state.printedValidFrom.slice(0, 10),
    printedUntil: state.printedValidUntil.slice(0, 10),
    printedUntilTime: state.printedValidUntil,
    printedPassed: now > state.printedValidUntil,
    usableUntil: usableUntil(r.travelDate),
    daysLeft: left,
    soon: status === 'released' && isSoon(left, SOON_DAYS),
    due: status === 'planned' && r.travelDate <= now.slice(0, 10),
    delay: latestDelay(r),
    releaseReason: r.releaseReason,
    releaseDate: r.releaseDate,
    redeemedAt: r.redeemedAt,
    redeemedPrevious: r.redeemedPrevious,
    expiresAt: end ?? null,
    fromEva: r.fromEva ?? null,
    toEva: r.toEva ?? null,
    hasPdf: !!r.booking?.documents.some((d) => d.kind === 'original-pdf'),
  };
}

export interface JourneySections {
  /** Train binding lifted, earliest deadline first. */
  open: JourneyListItem[];
  /** Saved just in case, day of travel reached and still within the printed validity; earliest first. */
  due: JourneyListItem[];
  /** Saved just in case, day of travel still ahead; next departure first. */
  planned: JourneyListItem[];
  /** Redeemed, most recently travelled first. */
  redeemed: JourneyListItem[];
  /** Expired, most recently expired first. */
  expired: JourneyListItem[];
}

export function listSections(records: JourneyRecord[], now: LocalDateTime): JourneySections {
  const items = records.map((r) => listItem(r, now));
  const by = (s: Status) => items.filter((i) => i.status === s);
  const byDeparture = (a: JourneyListItem, b: JourneyListItem) =>
    (a.departure ?? a.travelDate).localeCompare(b.departure ?? b.travelDate);
  return {
    open: by('released').sort((a, b) => a.usableUntil.localeCompare(b.usableUntil)),
    due: by('planned')
      .filter((i) => i.due)
      .sort(byDeparture),
    planned: by('planned')
      .filter((i) => !i.due)
      .sort(byDeparture),
    redeemed: by('redeemed').sort((a, b) => (b.redeemedAt ?? '').localeCompare(a.redeemedAt ?? '')),
    expired: by('expired').sort((a, b) => (b.expiresAt ?? '').localeCompare(a.expiresAt ?? '')),
  };
}

/**
 * Reminder to back up a lifted train binding (journey detail): nothing recorded yet, or only entries
 * without an image, such as the delay given when adding the ticket. A screenshot from the DB Navigator
 * or a photo of the departure board proves more. Only while the journey is usable.
 */
export function evidenceReminder(
  status: Status,
  evidence: readonly { kind: 'note' | 'photo' | 'screenshot' }[],
): 'missing' | 'noImage' | null {
  if (status !== 'released') return null;
  if (evidence.length === 0) return 'missing';
  return evidence.some((e) => e.kind !== 'note') ? null : 'noImage';
}
