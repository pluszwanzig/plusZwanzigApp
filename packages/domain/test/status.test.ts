import { describe, expect, it } from 'vitest';
import {
  effectiveStatus,
  expiresAt,
  redeem,
  release,
  TransitionError,
  undoRedeem,
  undoRelease,
  type JourneyState,
} from '../src/status.ts';

/** Invented journey: travel date 03.03.2027, printed as valid until 04.03.2027 10:00. */
const planned: JourneyState = {
  status: 'planned',
  travelDate: '2027-03-03',
  printedValidFrom: '2027-03-03T00:00',
  printedValidUntil: '2027-03-04T10:00',
};
const delay = { reason: 'delay20', date: '2027-03-03', automatic: false } as const;
const released = release(planned, delay, '2027-03-03T12:00');

const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    if (e instanceof TransitionError) return e.code;
    throw e;
  }
  return undefined;
};

describe('effectiveStatus', () => {
  it('planned: expired after the printed validity', () => {
    expect(effectiveStatus(planned, '2027-03-04T10:00')).toBe('planned');
    expect(effectiveStatus(planned, '2027-03-04T10:01')).toBe('expired');
    expect(expiresAt(planned)).toBe('2027-03-04T10:00');
  });

  it('released: expired after travel date plus period, 23:59', () => {
    expect(effectiveStatus(released, '2028-03-03T23:59')).toBe('released');
    expect(effectiveStatus(released, '2028-03-04T00:00')).toBe('expired');
    expect(effectiveStatus(released, '2029-01-01T00:00', 2)).toBe('released');
    expect(expiresAt(released)).toBe('2028-03-03T23:59');
  });

  it('redeemed never expires', () => {
    const r = redeem(planned, '2027-03-03', '2027-03-03T20:00');
    expect(effectiveStatus(r, '2099-01-01T00:00')).toBe('redeemed');
    expect(expiresAt(r)).toBeUndefined();
  });
});

describe('planned → train binding released', () => {
  it('sets reason, date and origin', () => {
    expect(released.status).toBe('released');
    expect(released.release).toEqual(delay);
    const auto = release(planned, { ...delay, automatic: true }, '2027-03-03T09:40');
    expect(auto.release?.automatic).toBe(true);
  });

  it('is allowed retroactively, even if the printed validity has already ended', () => {
    expect(effectiveStatus(planned, '2027-03-04T20:00')).toBe('expired');
    const r = release(planned, delay, '2027-03-04T20:00');
    expect(effectiveStatus(r, '2027-03-04T20:00')).toBe('released');
  });

  it('only accepts a date within the printed validity and not in the future', () => {
    expect(code(() => release(planned, { ...delay, date: '2027-03-02' }, '2027-03-05T00:00'))).toBe(
      'date-outside-validity',
    );
    expect(code(() => release(planned, { ...delay, date: '2027-03-05' }, '2027-03-06T00:00'))).toBe(
      'date-outside-validity',
    );
    expect(code(() => release(planned, { ...delay, date: '2027-03-04' }, '2027-03-03T12:00'))).toBe(
      'date-in-future',
    );
    expect(release(planned, { ...delay, date: '2027-03-04' }, '2027-03-04T08:00').status).toBe('released');
  });

  it('rejects if the journey is not planned', () => {
    expect(code(() => release(released, delay, '2027-03-03T12:00'))).toBe('not-planned');
    const r = redeem(planned, '2027-03-03', '2027-03-03T20:00');
    expect(code(() => release(r, delay, '2027-03-03T20:00'))).toBe('not-planned');
  });
});

describe('undo: train binding released → planned', () => {
  it('restores "planned" and removes the release', () => {
    const p = undoRelease(released);
    expect(p).toEqual(planned);
  });

  it('rejects if not released', () => {
    expect(code(() => undoRelease(planned))).toBe('not-released');
  });
});

describe('→ redeemed', () => {
  it('from planned, within the printed validity', () => {
    const r = redeem(planned, '2027-03-04', '2027-03-04T09:00');
    expect(r.status).toBe('redeemed');
    expect(r.redeemed).toEqual({ date: '2027-03-04', previous: 'planned' });
    expect(code(() => redeem(planned, '2027-03-05', '2027-03-06T00:00'))).toBe('date-outside-validity');
  });

  it('from train binding released, up to "usable until", also entered retroactively', () => {
    const r = redeem(released, '2028-03-03', '2028-03-20T12:00');
    expect(r.redeemed).toEqual({ date: '2028-03-03', previous: 'released' });
    expect(r.release).toEqual(delay);
    expect(code(() => redeem(released, '2028-03-04', '2028-03-20T12:00'))).toBe('date-outside-validity');
    expect(code(() => redeem(released, '2027-03-02', '2028-03-20T12:00'))).toBe('date-outside-validity');
  });

  it('not in the future and not twice', () => {
    expect(code(() => redeem(planned, '2027-03-04', '2027-03-03T12:00'))).toBe('date-in-future');
    const r = redeem(planned, '2027-03-03', '2027-03-03T20:00');
    expect(code(() => redeem(r, '2027-03-03', '2027-03-03T20:00'))).toBe('already-redeemed');
  });
});

describe('undo redemption', () => {
  it('returns to the previous status, including the release', () => {
    expect(undoRedeem(redeem(planned, '2027-03-03', '2027-03-03T20:00'))).toEqual(planned);
    expect(undoRedeem(redeem(released, '2027-05-01', '2027-05-01T20:00'))).toEqual(released);
  });

  it('afterwards "expired" follows from the date again', () => {
    const back = undoRedeem(redeem(planned, '2027-03-03', '2027-03-03T20:00'));
    expect(effectiveStatus(back, '2027-04-01T00:00')).toBe('expired');
  });

  it('rejects if not redeemed', () => {
    expect(code(() => undoRedeem(released))).toBe('not-redeemed');
  });
});

it('never mutates the input state', () => {
  const copy = structuredClone(planned);
  release(planned, delay, '2027-03-03T12:00');
  redeem(planned, '2027-03-03', '2027-03-03T20:00');
  expect(planned).toEqual(copy);
});
