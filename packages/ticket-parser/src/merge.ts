import type { BarcodeDraft } from './barcode/flex.ts';
import type { Field, LegDraft, TicketDraft } from './types.ts';

const SCALARS = [
  'ticketCode',
  'bookedAt',
  'travelerName',
  'from',
  'to',
  'via',
  'offer',
  'travelClass',
  'discount',
  'validFrom',
  'validUntil',
  'travelDate',
] as const;

/** Text warnings that are resolved when the barcode supplies the field. */
const RESOLVED_BY: Record<string, (d: TicketDraft) => boolean> = {
  'Ticket code not found': (d) => !!d.ticketCode,
  'Validity not found': (d) => !!d.validFrom && !!d.validUntil,
  'Offer not found': (d) => !!d.offer,
  'Class not found': (d) => !!d.travelClass,
  'Travel date not found': (d) => !!d.travelDate,
  'Connection not found': (d) => d.legs.length > 0,
  'Route cannot be split unambiguously': (d) => !!d.from && !!d.to,
};

const squash = (v: unknown): unknown => (typeof v === 'string' ? v.replace(/\s+/g, '') : v);

function mergeField<T>(text: Field<T> | undefined, barcode: Field<T> | undefined): Field<T> | undefined {
  if (!text) return barcode;
  if (!barcode || squash(text.value) === squash(barcode.value)) return text;
  return { ...text, conflict: { value: barcode.value, source: barcode.source } };
}

/**
 * Merges PDF text and barcode into one draft.
 * The text takes precedence; if the barcode differs, the field carries the conflict.
 */
export function mergeDrafts(text: TicketDraft | undefined, barcode: BarcodeDraft | undefined): TicketDraft {
  const out: TicketDraft = text
    ? { ...text, legs: text.legs.map((l) => ({ ...l })), warnings: [] }
    : { layout: 'unknown', legs: [], warnings: [] };
  if (barcode) {
    for (const k of SCALARS) {
      const merged = mergeField<unknown>(text?.[k], barcode[k]);
      if (merged) (out as unknown as Record<string, unknown>)[k] = merged;
    }
    out.legs = mergeLegs(out.legs, barcode.legs);
  }
  const textWarnings = (text?.warnings ?? []).filter((w) => {
    const key = Object.keys(RESOLVED_BY).find((p) => w.startsWith(p));
    return !key || !RESOLVED_BY[key]!(out);
  });
  out.warnings = [...textWarnings, ...(barcode?.warnings ?? [])];
  return out;
}

function mergeLegs(textLegs: LegDraft[], barcodeLegs: LegDraft[]): LegDraft[] {
  if (textLegs.length === 0) return barcodeLegs;
  return textLegs.map((leg) => {
    const b = barcodeLegs.find(
      (x) => x.category.value === leg.category.value && x.number.value === leg.number.value,
    );
    if (!b) return leg;
    const merged: LegDraft = { ...leg };
    const trainBound = mergeField(leg.trainBound, b.trainBound);
    if (trainBound) merged.trainBound = trainBound;
    if (leg.departure && b.departure) {
      merged.departure = { ...leg.departure, time: mergeField(leg.departure.time, b.departure.time)! };
    }
    return merged;
  });
}

/** All fields with a conflict between text and barcode, as paths. */
export function conflicts(d: TicketDraft): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (v && typeof v === 'object' && 'conflict' in v && v.conflict) out.push(k);
  }
  d.legs.forEach((l, i) => {
    if (l.trainBound?.conflict) out.push(`legs.${i}.trainBound`);
    if (l.departure?.time.conflict) out.push(`legs.${i}.departure.time`);
  });
  return out;
}
