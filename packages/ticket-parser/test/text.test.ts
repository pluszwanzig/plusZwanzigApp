import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseTicketText } from '../src/text/online-ticket.ts';
import type { TicketDraft } from '../src/types.ts';

const fixture = (name: string): string => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');

/** Values only, without source. */
function values(d: TicketDraft): Record<string, unknown> {
  const v = <T>(f: { value: T } | undefined): T | undefined => f?.value;
  return {
    layout: d.layout,
    orderNumber: v(d.orderNumber),
    ticketCode: v(d.ticketCode),
    bookedAt: v(d.bookedAt),
    totalPriceCents: v(d.totalPriceCents),
    travelerName: v(d.travelerName),
    from: v(d.from),
    to: v(d.to),
    via: v(d.via),
    offer: v(d.offer),
    travelClass: v(d.travelClass),
    discount: v(d.discount),
    validFrom: v(d.validFrom),
    validUntil: v(d.validUntil),
    travelDate: v(d.travelDate),
    legs: d.legs.map((l) => ({
      category: v(l.category),
      number: v(l.number),
      departure: {
        station: v(l.departure?.station),
        time: v(l.departure?.time),
        platform: v(l.departure?.platform),
      },
      arrival: { station: v(l.arrival?.station), time: v(l.arrival?.time), platform: v(l.arrival?.platform) },
      trainBound: v(l.trainBound),
      coach: v(l.coach),
      seat: v(l.seat),
      reservationNumber: v(l.reservationNumber),
    })),
    delayRuleQuote: v(d.delayRuleQuote),
  };
}

const EXPECTED = {
  layout: 'online-ticket',
  orderNumber: '100200300400',
  ticketCode: 'QX7T2KLM',
  bookedAt: '2027-02-20T18:47',
  totalPriceCents: 4590,
  travelerName: 'Erika Mustermann',
  from: 'Köln Hbf',
  to: 'Münster(Westf)Hbf',
  via: '<1080>(SOL*W)*HA*DO*(LÜD/HAM*DT)',
  offer: 'Sparpreis',
  travelClass: 1,
  discount: 'BC50',
  validFrom: '2027-03-03T00:00',
  validUntil: '2027-03-04T10:00',
  travelDate: '2027-03-03',
  legs: [
    {
      category: 'IC',
      number: '2012',
      departure: { station: 'Köln Hbf', time: '2027-03-03T08:05', platform: '4' },
      arrival: { station: 'Münster(Westf)Hbf', time: '2027-03-03T09:52', platform: '11' },
      trainBound: true,
      coach: '7',
      seat: '61',
      reservationNumber: '900800700600',
    },
  ],
  delayRuleQuote:
    'Bei einer zu erwartenden Verspätung ab 20 Minuten am Zielbahnhof Ihrer Fahrkarte ist die Zugbindung Ihrer Fahrt ohne besondere Bescheinigung aufgehoben.',
};

describe('parseTicketText: Online-Ticket', () => {
  it.each(['online-ticket.raw.txt', 'online-ticket.layout.txt', 'online-ticket.android.txt'])(
    'reads all fields from %s',
    (name) => {
      const d = parseTicketText(fixture(name));
      expect(values(d)).toEqual(EXPECTED);
      expect(d.warnings).toEqual([]);
    },
  );

  it('marks every field as PDF text', () => {
    const d = parseTicketText(fixture('online-ticket.raw.txt'));
    expect(d.orderNumber?.source).toBe('pdf-text');
    expect(d.legs[0]?.departure?.time.source).toBe('pdf-text');
  });

  it('handles Windows line endings and non-breaking spaces', () => {
    const text = fixture('online-ticket.raw.txt')
      .replace(/\n/g, '\r\n')
      .replace(/Köln Hbf/g, 'Köln Hbf');
    expect(values(parseTicketText(text))).toEqual(EXPECTED);
  });

  it('reports an unknown layout instead of guessing', () => {
    const d = parseTicketText('Irgendein PDF\nmit Text');
    expect(d.layout).toBe('unknown');
    expect(d.legs).toEqual([]);
    expect(d.orderNumber).toBeUndefined();
  });

  it('returns found fields even for incomplete text, with warnings for the rest', () => {
    const text = fixture('online-ticket.raw.txt')
      .split('\n')
      .filter((l) => !l.startsWith('Gesamtpreis') && !l.startsWith('Ticketcode'))
      .join('\n');
    const d = parseTicketText(text);
    expect(d.orderNumber?.value).toBe('100200300400');
    expect(d.totalPriceCents).toBeUndefined();
    expect(d.ticketCode).toBeUndefined();
    expect(d.warnings).toEqual(
      expect.arrayContaining([expect.stringMatching(/Price/), expect.stringMatching(/Ticket code/)]),
    );
  });

  it('leaves the route open if it cannot be split unambiguously', () => {
    const text = fixture('online-ticket.raw.txt').replace(/^Köln Hbf\nMünster\(Westf\)Hbf\n/m, '');
    const d = parseTicketText(text);
    expect(d.from).toBeUndefined();
    expect(d.to).toBeUndefined();
    expect(d.warnings).toEqual(expect.arrayContaining([expect.stringMatching(/Route/)]));
  });
});
