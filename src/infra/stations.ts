import { buildStationIndex, type StationIndex } from '@pluszwanzig/domain';
import type { Stations } from '../usecases/import/ports';

let cached: StationIndex | undefined;

/** Bundled station list (scripts/fetch-stations.mts: OpenStation CC0, older names CC BY 4.0), loaded into memory once. */
export const stations: Stations = {
  index() {
    if (!cached) {
      const data = require('../../assets/stations/stations.json') as { stations: [number, string][] };
      cached = buildStationIndex(data.stations);
    }
    return cached;
  },
};
