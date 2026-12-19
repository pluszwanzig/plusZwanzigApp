import type { JourneyState } from '@pluszwanzig/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { changeStatus } from './change-status';
import type { StatusDeps } from './ports';
import type { JourneyRecord } from './view';

const record: JourneyRecord = {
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
  offer: null,
  travelClass: null,
  legs: [],
};

let stored: JourneyRecord;
let saved: JourneyState[];
let now = '2027-03-04T20:00';
const deps: StatusDeps = {
  repo: {
    load: async (id) => (id === 1 ? stored : null),
    saveState: async (_id, s) => {
      saved.push(s);
      stored = {
        ...stored,
        status: s.status,
        releaseReason: s.release?.reason ?? null,
        releaseDate: s.release?.date ?? null,
        releaseAutomatic: s.release?.automatic ?? null,
        redeemedAt: s.redeemed?.date ?? null,
        redeemedPrevious: s.redeemed?.previous ?? null,
      };
    },
  },
  clock: { nowBerlin: () => now },
};

beforeEach(() => {
  stored = { ...record };
  saved = [];
  now = '2027-03-04T20:00';
});

describe('changeStatus', () => {
  it('releases retroactively (printed validity already expired) and stores reason and date', async () => {
    expect(await changeStatus(deps, 1, { kind: 'release', reason: 'delay20', date: '2027-03-03' })).toEqual({
      ok: true,
    });
    expect(stored).toMatchObject({
      status: 'released',
      releaseReason: 'delay20',
      releaseDate: '2027-03-03',
      releaseAutomatic: false,
    });
  });

  it('undo clears reason, date and "automatic"', async () => {
    await changeStatus(deps, 1, { kind: 'release', reason: 'cancelled', date: '2027-03-03' });
    await changeStatus(deps, 1, { kind: 'undoRelease' });
    expect(stored).toMatchObject({
      status: 'planned',
      releaseReason: null,
      releaseDate: null,
      releaseAutomatic: null,
    });
  });

  it('redeeming keeps the release, undoing restores it', async () => {
    await changeStatus(deps, 1, { kind: 'release', reason: 'delay20', date: '2027-03-03' });
    await changeStatus(deps, 1, { kind: 'redeem', date: '2027-03-04' });
    expect(stored).toMatchObject({
      status: 'redeemed',
      redeemedAt: '2027-03-04',
      redeemedPrevious: 'released',
      releaseReason: 'delay20',
    });
    await changeStatus(deps, 1, { kind: 'undoRedeem' });
    expect(stored).toMatchObject({ status: 'released', redeemedAt: null, releaseReason: 'delay20' });
  });

  it('reports rule violations as a code and saves nothing', async () => {
    expect(await changeStatus(deps, 1, { kind: 'release', reason: 'delay20', date: '2027-03-05' })).toEqual({
      ok: false,
      code: 'date-outside-validity',
    });
    expect(await changeStatus(deps, 1, { kind: 'undoRelease' })).toEqual({ ok: false, code: 'not-released' });
    expect(await changeStatus(deps, 2, { kind: 'undoRelease' })).toEqual({ ok: false, code: 'not-found' });
    expect(saved).toEqual([]);
  });
});
