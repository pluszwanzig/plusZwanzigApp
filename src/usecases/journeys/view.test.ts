import { describe, expect, it } from 'vitest';
import { evidenceReminder, listItem, listSections, type JourneyRecord } from './view';

const base: JourneyRecord = {
  id: 1,
  fromName: 'Köln Hbf',
  toName: 'Münster(Westf)Hbf',
  travelDate: '2027-03-03',
  printedValidFrom: '2027-03-03T00:00:00+01:00',
  printedValidUntil: '2027-03-04T10:00:00+01:00',
  status: 'planned',
  releaseReason: null,
  releaseDate: null,
  releaseAutomatic: null,
  redeemedAt: null,
  redeemedPrevious: null,
  offer: 'Sparpreis',
  travelClass: 1,
  legs: [
    {
      position: 0,
      category: 'IC',
      number: '2012',
      departurePlanned: '2027-03-03T08:05:00+01:00',
      arrivalPlanned: '2027-03-03T09:52:00+01:00',
    },
  ],
};

describe('listItem', () => {
  it('shows both deadlines and the train', () => {
    const i = listItem(base, '2027-02-21T10:00');
    expect(i).toMatchObject({
      train: 'IC 2012',
      departure: '2027-03-03T08:05',
      status: 'planned',
      printedUntil: '2027-03-04',
      usableUntil: '2028-03-03',
      daysLeft: 11,
    });
  });

  it('a planned journey expires after the printed validity', () => {
    expect(listItem(base, '2027-03-04T10:01').status).toBe('expired');
  });

  it('a released journey counts down to "usable until"', () => {
    const r: JourneyRecord = {
      ...base,
      status: 'released',
      releaseReason: 'delay20',
      releaseDate: '2027-03-03',
    };
    const i = listItem(r, '2027-03-10T12:00');
    expect(i.status).toBe('released');
    expect(i.daysLeft).toBe(359);
    expect(i.soon).toBe(false);
    // "Expires soon" from 30 days before the end (fixed), counter-check one day earlier
    expect(listItem(r, '2028-02-02T12:00').soon).toBe(true);
    expect(listItem(r, '2028-02-01T12:00').soon).toBe(false);
  });

  it('uses the latest evidence with delay or cancellation for the chip', () => {
    const r: JourneyRecord = {
      ...base,
      evidence: [
        { delayMinutes: 25, cancelled: false, recordedAt: '2027-03-03T09:40:00+01:00' },
        { delayMinutes: null, cancelled: false, recordedAt: '2027-03-03T10:00:00+01:00' },
        { delayMinutes: 10, cancelled: false, recordedAt: '2027-03-03T08:00:00+01:00' },
      ],
    };
    expect(listItem(r, '2027-03-03T12:00').delay).toEqual({ kind: 'minutes', minutes: 25 });
    expect(listItem(base, '2027-03-03T12:00').delay).toBeNull();
  });
});

describe('listSections', () => {
  it('separates open and planned and sorts', () => {
    const later = {
      ...base,
      id: 2,
      legs: [{ ...base.legs[0]!, departurePlanned: '2027-03-05T07:00:00+01:00' }],
      travelDate: '2027-03-05',
    };
    const released = {
      ...base,
      id: 3,
      status: 'released' as const,
      releaseReason: 'cancelled' as const,
      releaseDate: '2027-03-03',
    };
    const expired = {
      ...base,
      id: 4,
      travelDate: '2026-01-01',
      printedValidUntil: '2026-01-02T10:00:00+01:00',
    };
    const s = listSections([later, base, released, expired], '2027-02-21T10:00');
    expect(s.open.map((i) => i.id)).toEqual([3]);
    expect(s.planned.map((i) => i.id)).toEqual([1, 2]);
    expect(s.expired.map((i) => i.id)).toEqual([4]);
    expect(s.due).toEqual([]);
    expect(s.redeemed).toEqual([]);
  });

  it('a journey saved just in case asks from its day of travel on, until the printed validity ends', () => {
    const later = {
      ...base,
      id: 2,
      legs: [{ ...base.legs[0]!, departurePlanned: '2027-03-05T07:00:00+01:00' }],
      travelDate: '2027-03-05',
    };
    const onTheDay = listSections([base, later], '2027-03-03T06:00');
    expect(onTheDay.due.map((i) => i.id)).toEqual([1]);
    expect(onTheDay.planned.map((i) => i.id)).toEqual([2]);
    // Next morning, still printed-valid until 10:00
    expect(listSections([base], '2027-03-04T09:59').due.map((i) => i.id)).toEqual([1]);
    // Counter-check: afterwards it is expired and no longer asks
    const after = listSections([base], '2027-03-04T10:01');
    expect(after.due).toEqual([]);
    expect(after.expired.map((i) => i.id)).toEqual([1]);
  });

  it('counter-check: a released journey is never due', () => {
    const released = {
      ...base,
      status: 'released' as const,
      releaseReason: 'delay20' as const,
      releaseDate: '2027-03-03',
    };
    const s = listSections([released], '2027-03-03T12:00');
    expect(s.due).toEqual([]);
    expect(s.open.map((i) => i.id)).toEqual([1]);
  });
});

describe('evidenceReminder', () => {
  const note = { kind: 'note' as const };
  const photo = { kind: 'photo' as const };
  const screenshot = { kind: 'screenshot' as const };

  it('asks for evidence while a released journey has none', () => {
    expect(evidenceReminder('released', [])).toBe('missing');
  });

  it('recommends an image while there are only notes (e.g. the delay from adding the ticket)', () => {
    expect(evidenceReminder('released', [note])).toBe('noImage');
    expect(evidenceReminder('released', [note, note])).toBe('noImage');
  });

  it('counter-check: any photo or screenshot ends the reminder', () => {
    expect(evidenceReminder('released', [note, photo])).toBeNull();
    expect(evidenceReminder('released', [screenshot])).toBeNull();
  });

  it('counter-check: no reminder unless the journey is usable', () => {
    for (const status of ['planned', 'redeemed', 'expired'] as const) {
      expect(evidenceReminder(status, [])).toBeNull();
    }
  });
});
