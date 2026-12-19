import { describe, expect, it } from 'vitest';
import { buildStationIndex, matchStation, searchName, suggestStations } from '../src/stations.ts';

const index = buildStationIndex([
  [8000206, 'Koblenz Hbf'],
  [8003701, 'Lingen(Ems)'],
  [8000263, 'Münster(Westf)Hbf'],
  [8000207, 'Köln Hbf'],
  [9000001, 'Neustadt (Holst)'],
  [9000002, 'Neustadt(Holst)'],
]);

describe('searchName', () => {
  it('folds umlauts, case, spaces and punctuation', () => {
    expect(searchName('Münster(Westf)Hbf')).toBe('muensterwestfhbf');
    expect(searchName('Münster (Westf) Hbf')).toBe('muensterwestfhbf');
    expect(searchName('KÖLN  HBF')).toBe('koelnhbf');
    expect(searchName('Straße-Süd')).toBe('strassesued');
  });
});

describe('matchStation', () => {
  it('finds the exact name', () => {
    expect(matchStation('Lingen(Ems)', index)).toEqual({
      kind: 'exact',
      candidates: [{ eva: 8003701, name: 'Lingen(Ems)' }],
    });
  });

  it('finds differently spelled names by search name', () => {
    expect(matchStation('Lingen (Ems)', index)).toEqual({
      kind: 'normalized',
      candidates: [{ eva: 8003701, name: 'Lingen(Ems)' }],
    });
  });

  it('reports ambiguous names with all candidates', () => {
    const m = matchStation('Neustadt Holst', index);
    expect(m.kind).toBe('ambiguous');
    expect(m.candidates.map((c) => c.eva)).toEqual([9000001, 9000002]);
  });

  it('reports no match', () => {
    expect(matchStation('Atlantis Hbf', index)).toEqual({ kind: 'none', candidates: [] });
    expect(matchStation('', index)).toEqual({ kind: 'none', candidates: [] });
  });
});

describe('suggestStations', () => {
  it('main station before shorter names with the same prefix', () => {
    const idx = buildStationIndex([
      [1, 'Münster-Roxel'],
      [2, 'Münster-Häger'],
      [3, 'Münster(Westf)Hbf'],
      [4, 'Münster-Zentrum Nord'],
    ]);
    expect(suggestStations('muenster', idx, 2).map((s) => s.name)).toEqual([
      'Münster(Westf)Hbf',
      'Münster-Häger',
    ]);
  });

  it('prefix before infix, shorter names first, umlauts ignored', () => {
    expect(suggestStations('mun', index).map((s) => s.name)).toEqual([]);
    expect(suggestStations('müns', index).map((s) => s.name)).toEqual(['Münster(Westf)Hbf']);
    expect(suggestStations('hbf', index).map((s) => s.name)).toEqual([
      'Köln Hbf',
      'Koblenz Hbf',
      'Münster(Westf)Hbf',
    ]);
    expect(suggestStations('neustadt', index, 1)).toHaveLength(1);
    expect(suggestStations('k', index)).toEqual([]);
  });
});
