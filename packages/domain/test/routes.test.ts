import { describe, expect, it } from 'vitest';
import { isSoon, searchRoutes, type RouteJourney } from '../src/routes.ts';

const j = (
  id: number,
  from: [number | null, string],
  to: [number | null, string],
  status = 'released',
): RouteJourney => ({
  id,
  from: { eva: from[0], name: from[1] },
  to: { eva: to[0], name: to[1] },
  status: status as RouteJourney['status'],
});

const koeln: [number, string] = [8000207, 'Köln Hbf'];
const muenster: [number, string] = [8000263, 'Münster(Westf)Hbf'];

describe('searchRoutes', () => {
  it('finds exact hits by EVA number', () => {
    const r = searchRoutes({ eva: 8000207, name: 'Köln Hbf' }, { eva: 8000263, name: 'x' }, [
      j(1, koeln, muenster),
    ]);
    expect(r.hits.map((x) => x.id)).toEqual([1]);
    expect(r.reverse).toEqual([]);
  });

  it('uses the name if an EVA number is missing', () => {
    const r = searchRoutes({ eva: null, name: 'Münster (Westf) Hbf' }, { eva: null, name: 'koeln hbf' }, [
      j(1, [null, 'Münster(Westf)Hbf'], [null, 'Köln Hbf']),
    ]);
    expect(r.hits.map((x) => x.id)).toEqual([1]);
  });

  it('shows the reverse direction separately as a hint', () => {
    const r = searchRoutes({ eva: 8000263, name: '' }, { eva: 8000207, name: '' }, [j(1, koeln, muenster)]);
    expect(r.hits).toEqual([]);
    expect(r.reverse.map((x) => x.id)).toEqual([1]);
  });

  it('only considers open journeys', () => {
    const r = searchRoutes({ eva: 8000207, name: '' }, { eva: 8000263, name: '' }, [
      j(1, koeln, muenster, 'planned'),
      j(2, koeln, muenster, 'redeemed'),
      j(3, koeln, muenster, 'expired'),
      j(4, koeln, muenster, 'released'),
    ]);
    expect(r.hits.map((x) => x.id)).toEqual([4]);
  });

  it('does not confuse other stations', () => {
    const r = searchRoutes({ eva: 8000207, name: '' }, { eva: 8000001, name: '' }, [j(1, koeln, muenster)]);
    expect(r).toEqual({ hits: [], reverse: [] });
  });
});

describe('isSoon', () => {
  it('from the threshold on and only for days still usable', () => {
    expect(isSoon(60, 60)).toBe(true);
    expect(isSoon(61, 60)).toBe(false);
    expect(isSoon(0, 60)).toBe(true);
    expect(isSoon(-1, 60)).toBe(false);
    expect(isSoon(null, 60)).toBe(false);
  });
});
