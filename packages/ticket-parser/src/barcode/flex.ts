import {
  addDays,
  localDate,
  localDateTime,
  minutesToHhmm,
  utcToBerlin,
  type LocalDate,
} from '@pluszwanzig/domain';
import type { Field, LegDraft, TicketDraft } from '../types.ts';
import fcb13 from './fcb13.schema.json';
import { parseFrame, type UicFrame } from './frame.ts';
import type { AsnModule } from './schema.ts';
import { decodeUper, type AsnValue } from './uper.ts';

/** What the barcode contributes to the draft. */
export type BarcodeDraft = Omit<TicketDraft, 'layout' | 'orderNumber' | 'totalPriceCents' | 'delayRuleQuote'>;

export interface BarcodeResult {
  frame: Pick<UicFrame, 'version' | 'rics' | 'keyId'> & { records: string[] };
  draft: BarcodeDraft;
}

/** Reads the frame and U_FLEX (FCB 1.3) from the raw bytes of the Aztec code. */
export function parseBarcode(raw: Uint8Array): BarcodeResult {
  const frame = parseFrame(raw);
  const info = {
    version: frame.version,
    rics: frame.rics,
    keyId: frame.keyId,
    records: frame.records.map((r) => `${r.tag}/${r.version}`),
  };
  const flex = frame.records.find((r) => r.tag === 'U_FLEX');
  if (!flex) return { frame: info, draft: { legs: [], warnings: ['No U_FLEX record in barcode'] } };
  if (flex.version !== '13') {
    return {
      frame: info,
      draft: { legs: [], warnings: [`U_FLEX version ${flex.version} not supported`] },
    };
  }
  const decoded = decodeUper(fcb13 as AsnModule, 'UicRailTicketData', flex.data);
  return { frame: info, draft: draftFromFlex(decoded) };
}

type Obj = { [k: string]: AsnValue };
const isObj = (v: AsnValue | undefined): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Uint8Array);
const obj = (v: AsnValue | undefined): Obj | undefined => (isObj(v) ? v : undefined);
const list = (v: AsnValue | undefined): AsnValue[] => (Array.isArray(v) ? v : []);
const str = (v: AsnValue | undefined): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined;
const num = (v: AsnValue | undefined): number | undefined => (typeof v === 'number' ? v : undefined);
const field = <T>(value: T): Field<T> => ({ value, source: 'barcode' });

/**
 * Maps decoded FCB data onto the draft.
 * Day values are relative: validFromDay and travelDate to the issuing day, validUntilDay to validFrom.
 * Times in openTicket and trainLink are local time, issuingTime is UTC.
 */
export function draftFromFlex(data: AsnValue): BarcodeDraft {
  const draft: BarcodeDraft = { legs: [], warnings: [] };
  const root = obj(data);
  const issuing = obj(root?.issuingDetail);
  const year = num(issuing?.issuingYear);
  const day = num(issuing?.issuingDay);
  if (!root || !issuing || year === undefined || day === undefined) {
    draft.warnings.push('Barcode without issuing details');
    return draft;
  }
  const issued: LocalDate = addDays(localDate(year, 1, 1), day - 1);

  const time = num(issuing.issuingTime);
  if (time !== undefined) {
    const [y, m, d] = issued.split('-').map(Number);
    draft.bookedAt = field(utcToBerlin(Date.UTC(y!, m! - 1, d!) + time * 60_000));
  }
  const pnr = str(issuing.issuerPNR);
  if (pnr) draft.ticketCode = field(pnr);

  const traveler = obj(list(obj(root.travelerDetail)?.traveler)[0]);
  const name = [str(traveler?.firstName), str(traveler?.lastName)].filter(Boolean).join(' ');
  if (name) draft.travelerName = field(name);

  const docs = list(root.transportDocument)
    .map((d) => obj(obj(obj(d)?.ticket)?.openTicket))
    .filter(isObj);
  if (docs.length !== 1) {
    draft.warnings.push(
      docs.length === 0 ? 'Barcode contains no ticket' : 'Barcode contains several tickets',
    );
    if (docs.length === 0) return draft;
  }
  const t = docs[0]!;

  const from = str(t.fromStationNameUTF8);
  const to = str(t.toStationNameUTF8);
  if (from) draft.from = field(from);
  if (to) draft.to = field(to);
  const via = str(t.validRegionDesc)?.replace(/^Via:\s*/, '');
  if (via) draft.via = field(via);

  const cls = t.classCode;
  if (cls === 'first' || cls === 'second') draft.travelClass = field(cls === 'first' ? 1 : 2);

  const tariff = obj(list(t.tariffs)[0]);
  const offer = str(tariff?.tariffDesc);
  if (offer) draft.offer = field(offer);
  const card = str(obj(list(tariff?.reductionCard)[0])?.cardName);
  if (card) draft.discount = field(card.replace(/\s+/g, ''));

  const fromDay = num(t.validFromDay);
  if (fromDay !== undefined) {
    const validFromDate = addDays(issued, fromDay);
    draft.validFrom = field(localDateTime(validFromDate, minutesToHhmm(num(t.validFromTime) ?? 0)));
    const untilDay = num(t.validUntilDay);
    const untilTime = num(t.validUntilTime);
    if (untilDay !== undefined && untilTime !== undefined) {
      // 1440 stands for the end of the day
      const date = addDays(validFromDate, untilDay + (untilTime === 1440 ? 1 : 0));
      draft.validUntil = field(localDateTime(date, minutesToHhmm(untilTime % 1440)));
    }
  }

  for (const region of list(t.validRegion)) {
    const link = obj(obj(region)?.trainLink);
    if (!link) continue;
    const leg = legFromTrainLink(link, issued);
    if (leg) draft.legs.push(leg);
    else draft.warnings.push('Train in barcode not readable');
  }
  const first = draft.legs[0]?.departure?.time.value;
  if (first) draft.travelDate = field(first.slice(0, 10));

  return draft;
}

function legFromTrainLink(link: Obj, issued: LocalDate): LegDraft | undefined {
  const ia5 = str(link.trainIA5);
  const m = ia5 ? /^([A-Z]{1,5})\s?(\d{1,6})$/.exec(ia5) : null;
  const travelDay = num(link.travelDate);
  const dep = num(link.departureTime);
  if (!m || travelDay === undefined || dep === undefined) return undefined;
  const from = str(link.fromStationNameUTF8);
  return {
    category: field(m[1]!),
    number: field(m[2]!),
    departure: {
      ...(from ? { station: field(from) } : {}),
      time: field(localDateTime(addDays(issued, travelDay), minutesToHhmm(dep))),
    },
    trainBound: field(true),
  };
}
