/** "Change status" use case: release, undo release, redeem, undo redemption. */
import {
  redeem,
  release,
  TransitionError,
  undoRedeem,
  undoRelease,
  type LocalDate,
  type Release,
  type TransitionErrorCode,
} from '@pluszwanzig/domain';
import type { StatusDeps } from './ports';
import { journeyState } from './view';

export type StatusAction =
  | { kind: 'release'; reason: Release['reason']; date: LocalDate }
  | { kind: 'undoRelease' }
  | { kind: 'redeem'; date: LocalDate }
  | { kind: 'undoRedeem' };

export type StatusResult = { ok: true } | { ok: false; code: TransitionErrorCode | 'not-found' };

export async function changeStatus(
  deps: StatusDeps,
  journeyId: number,
  action: StatusAction,
): Promise<StatusResult> {
  const record = await deps.repo.load(journeyId);
  if (!record) return { ok: false, code: 'not-found' };
  const state = journeyState(record);
  const now = deps.clock.nowBerlin();
  try {
    const next =
      action.kind === 'release'
        ? release(state, { reason: action.reason, date: action.date, automatic: false }, now)
        : action.kind === 'undoRelease'
          ? undoRelease(state)
          : action.kind === 'redeem'
            ? redeem(state, action.date, now)
            : undoRedeem(state);
    await deps.repo.saveState(journeyId, next);
    return { ok: true };
  } catch (e) {
    if (e instanceof TransitionError) return { ok: false, code: e.code };
    throw e;
  }
}
