/** Route search "Do I have a ticket from A to B?" and deadline highlighting. */
import type { Status } from './status.ts';
import { searchName } from './stations.ts';

export interface StationRef {
  eva: number | null;
  name: string;
}

export interface RouteJourney {
  id: number;
  from: StationRef;
  to: StationRef;
  /** Effective status (including "expired"). */
  status: Status;
}

/** Same station: by EVA number if both have one, otherwise by search name. */
export function sameStation(a: StationRef, b: StationRef): boolean {
  if (a.eva !== null && b.eva !== null) return a.eva === b.eva;
  const na = searchName(a.name);
  return na !== '' && na === searchName(b.name);
}

/**
 * Hits: open journeys (train binding released) exactly from A to B.
 * Reverse direction: only as a hint, with no statement about validity.
 */
export function searchRoutes<J extends RouteJourney>(
  from: StationRef,
  to: StationRef,
  journeys: readonly J[],
): { hits: J[]; reverse: J[] } {
  const open = journeys.filter((j) => j.status === 'released');
  return {
    hits: open.filter((j) => sameStation(j.from, from) && sameStation(j.to, to)),
    reverse: open.filter((j) => sameStation(j.from, to) && sameStation(j.to, from)),
  };
}

/** "Expires soon" from this many days before the end of usability. Fixed, not a setting. */
export const SOON_DAYS = 30;

/** "Expires soon": at most `threshold` days left, and not yet over. */
export function isSoon(daysLeft: number | null, threshold: number): boolean {
  return daysLeft !== null && daysLeft >= 0 && daysLeft <= threshold;
}
