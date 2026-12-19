import type { JourneyState, LocalDateTime } from '@pluszwanzig/domain';
import type { JourneyRecord } from './view';

export interface JourneyRepository {
  load(id: number): Promise<JourneyRecord | null>;
  /** Writes status, cancellation and redemption; missing parts are cleared. */
  saveState(id: number, state: JourneyState): Promise<void>;
}

export interface StatusDeps {
  repo: JourneyRepository;
  clock: { nowBerlin(): LocalDateTime };
}
