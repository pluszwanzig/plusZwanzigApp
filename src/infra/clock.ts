import { utcToBerlin } from '@pluszwanzig/domain';
import type { Clock } from '../usecases/import/ports';

export const clock: Clock = {
  nowBerlin: () => utcToBerlin(Date.now()),
};
