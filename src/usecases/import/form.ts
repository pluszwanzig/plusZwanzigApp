/**
 * Review form (screen 09): editable model of a ticket draft.
 * Every field carries its source; whatever the user changes becomes "manual".
 */
import {
  addDays,
  berlinToIso,
  dateOf,
  localDateTime,
  matchStation,
  type LocalDate,
  type LocalDateTime,
  type StationIndex,
  type StationMatch,
} from '@pluszwanzig/domain';
import type { Source, TicketDraft } from '@pluszwanzig/ticket-parser';
import type { BookingRow, JourneyRow, LegRow } from './ports';

export interface LegForm {
  category: string;
  number: string;
  departureStation: string;
  departureTime: LocalDateTime | null;
  departurePlatform: string;
  arrivalStation: string;
  arrivalTime: LocalDateTime | null;
  arrivalPlatform: string;
  trainBound: boolean;
  coach: string;
  seat: string;
  reservationNumber: string;
}

export interface ReviewForm {
  from: string;
  fromEva: number | null;
  to: string;
  toEva: number | null;
  travelDate: LocalDate | null;
  validFrom: LocalDateTime | null;
  validUntil: LocalDateTime | null;
  via: string;
  offer: string;
  travelClass: 1 | 2 | null;
  discount: string;
  totalPriceCents: number | null;
  orderNumber: string;
  ticketCode: string;
  travelerName: string;
  bookedAt: LocalDateTime | null;
  delayRuleQuote: string;
  legs: LegForm[];
  /** Source per field (form key, legs as "legs.0.departureTime"). */
  sources: Record<string, Source>;
}

export interface ReviewState {
  form: ReviewForm;
  stations: { from: StationMatch; to: StationMatch };
  /** Fields for which text and barcode yield different values. */
  conflicts: string[];
  layoutKnown: boolean;
  warnings: string[];
}

export function formFromDraft(draft: TicketDraft, stations: StationIndex): ReviewState {
  const sources: Record<string, Source> = {};
  const conflicts: string[] = [];
  const take = <T>(
    key: string,
    f: { value: T; source: Source; conflict?: unknown } | undefined,
    empty: T,
  ): T => {
    if (!f) return empty;
    sources[key] = f.source;
    if (f.conflict) conflicts.push(key);
    return f.value;
  };

  const legs = draft.legs.map((l, i): LegForm => {
    const p = `legs.${i}.`;
    return {
      category: take(`${p}category`, l.category, ''),
      number: take(`${p}number`, l.number, ''),
      departureStation: take(`${p}departureStation`, l.departure?.station, ''),
      departureTime: take<LocalDateTime | null>(`${p}departureTime`, l.departure?.time, null),
      departurePlatform: take(`${p}departurePlatform`, l.departure?.platform, ''),
      arrivalStation: take(`${p}arrivalStation`, l.arrival?.station, ''),
      arrivalTime: take<LocalDateTime | null>(`${p}arrivalTime`, l.arrival?.time, null),
      arrivalPlatform: take(`${p}arrivalPlatform`, l.arrival?.platform, ''),
      trainBound: take(`${p}trainBound`, l.trainBound, false),
      coach: take(`${p}coach`, l.coach, ''),
      seat: take(`${p}seat`, l.seat, ''),
      reservationNumber: take(`${p}reservationNumber`, l.reservationNumber, ''),
    };
  });

  const from = take('from', draft.from, '');
  const to = take('to', draft.to, '');
  const fromMatch = matchStation(from, stations);
  const toMatch = matchStation(to, stations);

  const form: ReviewForm = {
    from,
    fromEva: fromMatch.candidates.length === 1 ? fromMatch.candidates[0]!.eva : null,
    to,
    toEva: toMatch.candidates.length === 1 ? toMatch.candidates[0]!.eva : null,
    travelDate: take<LocalDate | null>('travelDate', draft.travelDate, null),
    validFrom: take<LocalDateTime | null>('validFrom', draft.validFrom, null),
    validUntil: take<LocalDateTime | null>('validUntil', draft.validUntil, null),
    via: take('via', draft.via, ''),
    offer: take('offer', draft.offer, ''),
    travelClass: take<1 | 2 | null>('travelClass', draft.travelClass, null),
    discount: take('discount', draft.discount, ''),
    totalPriceCents: take<number | null>('totalPriceCents', draft.totalPriceCents, null),
    orderNumber: take('orderNumber', draft.orderNumber, ''),
    ticketCode: take('ticketCode', draft.ticketCode, ''),
    travelerName: take('travelerName', draft.travelerName, ''),
    bookedAt: take<LocalDateTime | null>('bookedAt', draft.bookedAt, null),
    delayRuleQuote: take('delayRuleQuote', draft.delayRuleQuote, ''),
    legs,
    sources,
  };
  return {
    form,
    stations: { from: fromMatch, to: toMatch },
    conflicts,
    layoutKnown: draft.layout !== 'unknown',
    warnings: draft.warnings,
  };
}

/** Sets a field and marks it as manual if the value changes. */
export function editField<K extends Exclude<keyof ReviewForm, 'legs' | 'sources'>>(
  form: ReviewForm,
  key: K,
  value: ReviewForm[K],
): ReviewForm {
  if (form[key] === value) return form;
  const next: ReviewForm = { ...form, [key]: value, sources: { ...form.sources, [key]: 'manual' } };
  // New travel date: leg times move along, gaps (e.g. arrival after midnight) are kept.
  if (key === 'travelDate' && form.travelDate && value) {
    const shift = daysBetween(form.travelDate, value as LocalDate);
    const move = (t: LocalDateTime | null) =>
      t ? localDateTime(addDays(dateOf(t), shift), t.slice(11, 16)) : null;
    next.legs = form.legs.map((l) => ({
      ...l,
      departureTime: move(l.departureTime),
      arrivalTime: move(l.arrivalTime),
    }));
  }
  return next;
}

const daysBetween = (a: LocalDate, b: LocalDate): number => {
  const utc = (d: LocalDate) =>
    Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((utc(b) - utc(a)) / 86_400_000);
};

/** Change station: set the name, re-match the EVA number (on save, if unambiguous). */
export function editStation(
  form: ReviewForm,
  which: 'from' | 'to',
  name: string,
  eva: number | null = null,
): ReviewForm {
  const evaKey = which === 'from' ? 'fromEva' : 'toEva';
  if (form[which] === name && form[evaKey] === eva) return form;
  return { ...form, [which]: name, [evaKey]: eva, sources: { ...form.sources, [which]: 'manual' } };
}

export function editLeg<K extends keyof LegForm>(
  form: ReviewForm,
  index: number,
  key: K,
  value: LegForm[K],
): ReviewForm {
  const leg = form.legs[index];
  if (!leg || leg[key] === value) return form;
  const legs = form.legs.map((l, i) => (i === index ? { ...l, [key]: value } : l));
  return { ...form, legs, sources: { ...form.sources, [`legs.${index}.${key}`]: 'manual' } };
}

/** Append a new leg (typed in or nothing recognised); stops prefilled with the journey origin and destination. */
export function addLeg(form: ReviewForm): ReviewForm {
  const i = form.legs.length;
  const leg: LegForm = {
    category: '',
    number: '',
    departureStation: i === 0 ? form.from : (form.legs[i - 1]?.arrivalStation ?? ''),
    departureTime: null,
    departurePlatform: '',
    arrivalStation: form.to,
    arrivalTime: null,
    arrivalPlatform: '',
    trainBound: true,
    coach: '',
    seat: '',
    reservationNumber: '',
  };
  const p = `legs.${i}.`;
  return {
    ...form,
    legs: [...form.legs, leg],
    sources: { ...form.sources, [`${p}category`]: 'manual', [`${p}number`]: 'manual' },
  };
}

/** Remove a leg; the source entries of the following legs shift up. */
export function removeLeg(form: ReviewForm, index: number): ReviewForm {
  if (!form.legs[index]) return form;
  const sources: Record<string, Source> = {};
  for (const [k, v] of Object.entries(form.sources)) {
    const m = /^legs\.(\d+)\.(.+)$/.exec(k);
    if (!m) sources[k] = v;
    else if (Number(m[1]) < index) sources[k] = v;
    else if (Number(m[1]) > index) sources[`legs.${Number(m[1]) - 1}.${m[2]}`] = v;
  }
  return { ...form, legs: form.legs.filter((_, i) => i !== index), sources };
}

/** Required fields for saving, as a list of the missing form keys. */
export function missingFields(form: ReviewForm): string[] {
  const missing: string[] = [];
  if (!form.from.trim()) missing.push('from');
  if (!form.to.trim()) missing.push('to');
  if (!form.travelDate) missing.push('travelDate');
  if (!form.validFrom) missing.push('validFrom');
  if (!form.validUntil) missing.push('validUntil');
  if (form.validFrom && form.validUntil && form.validFrom > form.validUntil) missing.push('validUntil');
  if (form.legs.some((l) => !l.category.trim() || !l.number.trim())) missing.push('train');
  return missing;
}

const orNull = (s: string): string | null => (s.trim() ? s.trim() : null);

function subset(sources: Record<string, Source>, prefix: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(sources)) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
  return out;
}

const BOOKING_KEYS = ['orderNumber', 'ticketCode', 'bookedAt', 'totalPriceCents', 'travelerName'];

/** Form → database rows. Timestamps become ISO text with the Berlin offset. */
export function rowsFromForm(
  form: ReviewForm,
  importSource: BookingRow['importSource'],
  now: LocalDateTime,
): { booking: BookingRow; journey: JourneyRow; legs: LegRow[] } {
  const missing = missingFields(form);
  if (missing.length) throw new Error(`Required fields missing: ${missing.join(', ')}`);
  const createdAt = berlinToIso(now);
  const iso = (dt: LocalDateTime | null): string | null => (dt ? berlinToIso(dt) : null);
  const top = Object.fromEntries(Object.entries(form.sources).filter(([k]) => !k.startsWith('legs.')));
  const bookingSources = Object.fromEntries(Object.entries(top).filter(([k]) => BOOKING_KEYS.includes(k)));
  const journeySources = Object.fromEntries(Object.entries(top).filter(([k]) => !BOOKING_KEYS.includes(k)));

  return {
    booking: {
      orderNumber: orNull(form.orderNumber),
      ticketCode: orNull(form.ticketCode),
      bookedAt: iso(form.bookedAt),
      totalPriceCents: form.totalPriceCents,
      travelerName: orNull(form.travelerName),
      importSource,
      sources: bookingSources,
      createdAt,
    },
    journey: {
      fromName: form.from.trim(),
      fromEva: form.fromEva,
      toName: form.to.trim(),
      toEva: form.toEva,
      via: orNull(form.via),
      offer: orNull(form.offer),
      travelClass: form.travelClass,
      discount: orNull(form.discount),
      printedValidFrom: berlinToIso(form.validFrom!),
      printedValidUntil: berlinToIso(form.validUntil!),
      travelDate: form.travelDate!,
      delayRuleQuote: orNull(form.delayRuleQuote),
      sources: journeySources,
      createdAt,
    },
    legs: form.legs.map((l, i) => ({
      position: i,
      category: l.category.trim(),
      number: l.number.trim(),
      departureName: orNull(l.departureStation),
      departureEva: null,
      departurePlanned: iso(l.departureTime),
      departurePlatform: orNull(l.departurePlatform),
      arrivalName: orNull(l.arrivalStation),
      arrivalEva: null,
      arrivalPlanned: iso(l.arrivalTime),
      arrivalPlatform: orNull(l.arrivalPlatform),
      trainBound: l.trainBound,
      coach: orNull(l.coach),
      seat: orNull(l.seat),
      reservationNumber: orNull(l.reservationNumber),
      sources: subset(form.sources, `legs.${i}.`),
    })),
  };
}
