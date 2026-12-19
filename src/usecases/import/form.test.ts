import { buildStationIndex } from '@pluszwanzig/domain';
import { describe, expect, it } from 'vitest';
import { addLeg, editField, editLeg, formFromDraft, missingFields, removeLeg, type ReviewForm } from './form';

const empty = (): ReviewForm =>
  formFromDraft({ layout: 'unknown', legs: [], warnings: [] }, buildStationIndex([])).form;

const filled = (): ReviewForm => ({
  ...empty(),
  from: 'Köln Hbf',
  to: 'Münster(Westf)Hbf',
  travelDate: '2027-03-03',
  validFrom: '2027-03-03T00:00',
  validUntil: '2027-03-04T10:00',
});

describe('legs in the form', () => {
  it('addLeg adds a train-bound leg with the journey origin and destination', () => {
    const f = addLeg(filled());
    expect(f.legs).toHaveLength(1);
    expect(f.legs[0]).toMatchObject({
      departureStation: 'Köln Hbf',
      arrivalStation: 'Münster(Westf)Hbf',
      trainBound: true,
    });
    expect(f.sources['legs.0.category']).toBe('manual');
  });

  it('a second leg starts at the destination of the first', () => {
    let f = addLeg(filled());
    f = editLeg(f, 0, 'arrivalStation', 'Hamm(Westf)Hbf');
    f = addLeg(f);
    expect(f.legs[1]?.departureStation).toBe('Hamm(Westf)Hbf');
  });

  it('counter-check: a leg without a train number blocks saving', () => {
    const f = addLeg(filled());
    expect(missingFields(f)).toEqual(['train']);
    const ok = editLeg(editLeg(f, 0, 'category', 'IC'), 0, 'number', '2012');
    expect(missingFields(ok)).toEqual([]);
  });

  it('removeLeg removes the leg and shifts the sources of the remaining ones accordingly', () => {
    let f = addLeg(addLeg(filled()));
    f = editLeg(f, 1, 'seat', '61');
    f = removeLeg(f, 0);
    expect(f.legs).toHaveLength(1);
    expect(f.legs[0]?.seat).toBe('61');
    expect(f.sources['legs.0.seat']).toBe('manual');
    expect(f.sources['legs.1.category']).toBeUndefined();
  });
});

describe('changing the travel date', () => {
  it('shifts leg times along, including an arrival after midnight', () => {
    let f = addLeg(filled());
    f = editLeg(f, 0, 'departureTime', '2027-03-03T23:10');
    f = editLeg(f, 0, 'arrivalTime', '2027-03-04T00:40');
    f = editField(f, 'travelDate', '2027-03-31');
    expect([f.legs[0]?.departureTime, f.legs[0]?.arrivalTime]).toEqual([
      '2027-03-31T23:10',
      '2027-04-01T00:40',
    ]);
  });

  it('counter-check: other fields leave the times unchanged', () => {
    let f = addLeg(filled());
    f = editLeg(f, 0, 'departureTime', '2027-03-03T08:05');
    f = editField(f, 'offer', 'Flexpreis');
    expect(f.legs[0]?.departureTime).toBe('2027-03-03T08:05');
  });
});
