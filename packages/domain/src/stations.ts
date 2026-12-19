/** Matches station names from the ticket to EVA numbers from the bundled list. */

export interface Station {
  eva: number;
  name: string;
}

export interface StationIndex {
  byName: Map<string, Station>;
  bySearchName: Map<string, Station[]>;
}

export type StationMatch =
  | { kind: 'exact' | 'normalized'; candidates: [Station] }
  | { kind: 'ambiguous'; candidates: Station[] }
  | { kind: 'none'; candidates: [] };

const FOLD: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** Comparison form: lower case, umlauts spelled out, letters and digits only. */
export function searchName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => FOLD[c]!)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function buildStationIndex(rows: readonly (readonly [number, string])[]): StationIndex {
  const byName = new Map<string, Station>();
  const bySearchName = new Map<string, Station[]>();
  for (const [eva, name] of rows) {
    const s = { eva, name };
    byName.set(name, s);
    const key = searchName(name);
    bySearchName.set(key, [...(bySearchName.get(key) ?? []), s]);
  }
  return { byName, bySearchName };
}

export function matchStation(name: string, index: StationIndex): StationMatch {
  const trimmed = name.trim();
  const exact = index.byName.get(trimmed);
  if (exact) return { kind: 'exact', candidates: [exact] };
  const key = searchName(trimmed);
  const found = key ? (index.bySearchName.get(key) ?? []) : [];
  if (found.length === 1) return { kind: 'normalized', candidates: [found[0]!] };
  if (found.length > 1) return { kind: 'ambiguous', candidates: found };
  return { kind: 'none', candidates: [] };
}

/** Suggestions while typing: prefix before infix matches, main stations first, then shorter names. */
export function suggestStations(query: string, index: StationIndex, limit = 8): Station[] {
  const q = searchName(query);
  if (q.length < 2) return [];
  const starts: Station[] = [];
  const contains: Station[] = [];
  for (const [key, list] of index.bySearchName) {
    if (key.startsWith(q)) starts.push(...list);
    else if (key.includes(q)) contains.push(...list);
  }
  const hbf = (s: Station) => (/\bHbf\b/.test(s.name) ? 0 : 1);
  const rank = (a: Station, b: Station) =>
    hbf(a) - hbf(b) || a.name.length - b.name.length || a.name.localeCompare(b.name, 'de');
  return [...starts.sort(rank), ...contains.sort(rank)].slice(0, limit);
}
