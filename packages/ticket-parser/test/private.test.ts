// Acceptance test with the real ticket from fixtures/private/. Skipped without these files.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { conflicts, mergeDrafts, parseBarcode, parseTicketText } from '../src/index.ts';

const dir = new URL('../../../fixtures/private/', import.meta.url);
const file = (name: string): URL => new URL(name, dir);
const TEXTS = ['ticket.pdftotext-raw.txt', 'ticket.pdftotext-layout.txt', 'ticket.android-pdfrenderer.txt'];
const available = [...TEXTS, 'aztec_ref_pdf.bin', 'aztec_ref_shot.bin', 'm1-expected.json'].every((n) =>
  existsSync(file(n)),
);

describe.skipIf(!available)('sample ticket (private)', () => {
  const exp = available ? JSON.parse(readFileSync(file('m1-expected.json'), 'utf8')) : {};

  it.each(TEXTS)('yields exactly the expected values from %s and the barcode', (name) => {
    const barcode = parseBarcode(new Uint8Array(readFileSync(file('aztec_ref_pdf.bin'))));
    const d = mergeDrafts(parseTicketText(readFileSync(file(name), 'utf8')), barcode.draft);
    const leg = d.legs[0];
    expect({
      from: d.from?.value,
      to: d.to?.value,
      train: `${leg?.category.value} ${leg?.number.value}`,
      travelDate: d.travelDate?.value,
      departure: leg?.departure?.time.value,
      arrival: leg?.arrival?.time.value,
      offer: d.offer?.value,
      travelClass: d.travelClass?.value,
      discount: d.discount?.value,
      totalPriceCents: d.totalPriceCents?.value,
      orderNumber: d.orderNumber?.value,
      ticketCode: d.ticketCode?.value,
      validFrom: d.validFrom?.value,
      validUntil: d.validUntil?.value,
      coach: leg?.coach?.value,
      seat: leg?.seat?.value,
    }).toEqual(exp);
    expect(d.legs).toHaveLength(1);
    expect(leg?.trainBound?.value).toBe(true);
    expect(conflicts(d)).toEqual([]);
    expect(d.warnings).toEqual([]);
  });

  it('barcode frame: UIC 918.3, version 02, DB, U_FLEX', () => {
    const a = parseBarcode(new Uint8Array(readFileSync(file('aztec_ref_pdf.bin'))));
    expect(a.frame).toMatchObject({ version: '02', rics: '1080', records: ['U_FLEX/13'] });
  });
});
