import type { LocalDate, LocalDateTime } from '@pluszwanzig/domain';

/** Where a field value comes from. */
export type Source = 'pdf-text' | 'barcode' | 'manual';

export interface Field<T> {
  value: T;
  source: Source;
  /** Set when a second source yields a different value. */
  conflict?: { value: T; source: Source };
}

export interface StopDraft {
  /** Missing when the source only knows the time (barcode). */
  station?: Field<string>;
  time: Field<LocalDateTime>;
  platform?: Field<string>;
}

export interface LegDraft {
  /** e.g. "IC" */
  category: Field<string>;
  /** e.g. "2206" */
  number: Field<string>;
  departure?: StopDraft;
  arrival?: StopDraft;
  trainBound?: Field<boolean>;
  coach?: Field<string>;
  seat?: Field<string>;
  reservationNumber?: Field<string>;
}

/** Result of all extraction steps, to be checked by the user before saving. */
export interface TicketDraft {
  /** Detected layout; "unknown" leads to manual entry. */
  layout: 'online-ticket' | 'unknown';
  orderNumber?: Field<string>;
  ticketCode?: Field<string>;
  bookedAt?: Field<LocalDateTime>;
  totalPriceCents?: Field<number>;
  travelerName?: Field<string>;
  from?: Field<string>;
  to?: Field<string>;
  via?: Field<string>;
  /** e.g. "Super Sparpreis" */
  offer?: Field<string>;
  travelClass?: Field<1 | 2>;
  /** e.g. "BC25" */
  discount?: Field<string>;
  validFrom?: Field<LocalDateTime>;
  validUntil?: Field<LocalDateTime>;
  travelDate?: Field<LocalDate>;
  legs: LegDraft[];
  /** Verbatim notice on train binding in case of delay, for the evidence page. */
  delayRuleQuote?: Field<string>;
  /** Notes on fields that could not be read, or not unambiguously. */
  warnings: string[];
}
