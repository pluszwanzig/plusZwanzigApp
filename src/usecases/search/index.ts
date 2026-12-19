/** Route search (screen 10): offline station suggestions and matches. */
import { suggestStations, type Station } from '@pluszwanzig/domain';
import { stations } from '../../infra/stations';

/** The route search is not finished yet: tab and screen are greyed out, the fields take no input. */
export const SEARCH_READY = false;

export const stationSearch = {
  suggest: (query: string): Station[] => suggestStations(query, stations.index()),
};

export { useRouteSearch } from '../journeys/queries';
export type { Station };
