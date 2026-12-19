import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { draftFromFlex } from '../src/barcode/flex.ts';
import { conflicts, mergeDrafts } from '../src/merge.ts';
import { parseTicketText } from '../src/text/online-ticket.ts';
import { FLEX } from './support/test-ticket.ts';

const text = (): ReturnType<typeof parseTicketText> =>
  parseTicketText(readFileSync(new URL('fixtures/online-ticket.raw.txt', import.meta.url), 'utf8'));

describe('draftFromFlex', () => {
  it('converts relative days and UTC time', () => {
    const d = draftFromFlex(FLEX);
    expect(d.bookedAt?.value).toBe('2027-02-20T18:47');
    expect(d.validFrom?.value).toBe('2027-03-03T00:00');
    expect(d.validUntil?.value).toBe('2027-03-04T10:00');
    expect(d.travelDate?.value).toBe('2027-03-03');
    expect(d.legs[0]?.departure?.time.value).toBe('2027-03-03T08:05');
    expect(d.legs[0]?.trainBound?.value).toBe(true);
    expect(d.ticketCode?.source).toBe('barcode');
    expect(d.warnings).toEqual([]);
  });

  it('takes route, via, offer, class, discount and name', () => {
    const d = draftFromFlex(FLEX);
    expect([d.from?.value, d.to?.value, d.via?.value]).toEqual([
      'Köln Hbf',
      'Münster(Westf)Hbf',
      '<1080>(SOL*W)*HA*DO*(LÜD/HAM*DT)',
    ]);
    expect([d.offer?.value, d.travelClass?.value, d.discount?.value, d.travelerName?.value]).toEqual([
      'Sparpreis',
      1,
      'BC50',
      'Erika Mustermann',
    ]);
  });

  it('treats 1440 minutes as the end of the day', () => {
    const t = FLEX.transportDocument[0]!.ticket.openTicket;
    const d = draftFromFlex({
      ...FLEX,
      transportDocument: [{ ticket: { openTicket: { ...t, validUntilTime: 1440 } } }],
    });
    expect(d.validUntil?.value).toBe('2027-03-05T00:00');
  });

  it('reports missing issuing details', () => {
    expect(draftFromFlex({}).warnings).toEqual(['Barcode without issuing details']);
  });
});

describe('mergeDrafts', () => {
  it('text and barcode agree: no conflicts', () => {
    const d = mergeDrafts(text(), draftFromFlex(FLEX));
    expect(conflicts(d)).toEqual([]);
    expect(d.ticketCode?.source).toBe('pdf-text');
    expect(d.warnings).toEqual([]);
  });

  it('marks differences and keeps the text value', () => {
    const flex = structuredClone(FLEX);
    flex.issuingDetail.issuerPNR = 'ANDERS99';
    flex.transportDocument[0]!.ticket.openTicket.validRegion[0]!.trainLink.departureTime = 490;
    const d = mergeDrafts(text(), draftFromFlex(flex));
    expect(d.ticketCode).toEqual({
      value: 'QX7T2KLM',
      source: 'pdf-text',
      conflict: { value: 'ANDERS99', source: 'barcode' },
    });
    expect(conflicts(d)).toEqual(['ticketCode', 'legs.0.departure.time']);
  });

  it('fills gaps in the text from the barcode and resolves the warning', () => {
    const t = parseTicketText(
      readFileSync(new URL('fixtures/online-ticket.raw.txt', import.meta.url), 'utf8').replace(
        /^Köln Hbf\nMünster\(Westf\)Hbf\n/m,
        '',
      ),
    );
    expect(t.from).toBeUndefined();
    const d = mergeDrafts(t, draftFromFlex(FLEX));
    expect([d.from?.value, d.from?.source, d.to?.value]).toEqual([
      'Köln Hbf',
      'barcode',
      'Münster(Westf)Hbf',
    ]);
    expect(d.warnings.some((w) => w.startsWith('Route'))).toBe(false);
  });

  it('barcode only (screenshot): layout unknown, data from the barcode', () => {
    const d = mergeDrafts(undefined, draftFromFlex(FLEX));
    expect(d.layout).toBe('unknown');
    expect(d.from?.value).toBe('Köln Hbf');
    expect(d.orderNumber).toBeUndefined();
  });
});
