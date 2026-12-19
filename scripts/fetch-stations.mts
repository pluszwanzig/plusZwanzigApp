// Builds assets/stations/stations.json from DB InfraGO OpenStation (NeTEx, CC0), plus the names of the 2020 list
// (scripts/data/stations-2020.json, CC BY 4.0) that OpenStation does not contain.
// Usage: node scripts/fetch-stations.mts [local NeTEx file]   (without a file: downloads the current one)
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import sax from 'sax';
import { searchName } from '../packages/domain/src/stations.ts';

const NETEX_URL = 'https://bahnhof.de/daten/netex'; // redirects to the Mobilithek download, gzip-encoded
const MIN_STATIONS = 6000; // plausibility floor (12/2026: 6,554)

interface Legacy {
  source: string;
  sourceUrl: string;
  license: string;
  attribution: string;
  stand: string;
  stations: [number, string][];
}

interface StopPlace {
  name: string;
  evas: number[];
}

/** Reads the StopPlaces with their own name and EVA numbers; names and keys of nested quays are ignored. */
async function readStopPlaces(
  input: NodeJS.ReadableStream,
): Promise<{ published: string; places: StopPlace[] }> {
  const parser = sax.createStream(true, { trim: false });
  const path: string[] = [];
  const places: StopPlace[] = [];
  let published = '';
  const texts: string[] = []; // own text of each open element (Name has mixed content)
  let place: StopPlace | undefined;
  let key = '';

  parser.on('opentag', (tag) => {
    path.push(tag.name);
    texts.push('');
    if (tag.name === 'StopPlace') place = { name: '', evas: [] };
  });
  parser.on('text', (t) => (texts[texts.length - 1] += t)); // may arrive in several pieces
  parser.on('closetag', (name) => {
    const text = texts.pop()!;
    const at = path.slice(-4).join('/');
    if (name === 'PublicationTimestamp' && path.length === 2) published = text.trim();
    else if (place && name === 'Name' && path.at(-2) === 'StopPlace') place.name = text.trim();
    else if (place && at === 'StopPlace/keyList/KeyValue/Key') key = text.trim();
    else if (place && at === 'StopPlace/keyList/KeyValue/Value' && key === 'EVA')
      place.evas.push(Number(text.trim()));
    else if (name === 'StopPlace' && place) {
      places.push(place);
      place = undefined;
    }
    path.pop();
  });

  await new Promise<void>((resolve, reject) => {
    parser.on('error', reject);
    parser.on('end', resolve);
    input.on('error', reject);
    input.pipe(parser);
  });
  return { published, places };
}

async function netexStream(): Promise<NodeJS.ReadableStream> {
  const file = process.argv[2];
  if (file) return createReadStream(file);
  const res = await fetch(NETEX_URL);
  if (!res.ok || !res.body) throw new Error(`${res.status} ${NETEX_URL}`);
  return Readable.fromWeb(res.body);
}

const legacy = JSON.parse(
  readFileSync(new URL('data/stations-2020.json', import.meta.url), 'utf8'),
) as Legacy;
const legacyEvas = new Set(legacy.stations.map(([eva]) => eva));
const { published, places } = await readStopPlaces(await netexStream());
if (!/^\d{4}-\d{2}-\d{2}T/.test(published)) throw new Error(`No publication timestamp: "${published}"`);

// One row per station. Of several EVA numbers keep the one from the 2020 list, so stored journeys keep theirs;
// otherwise the first (the main line station).
const current = places
  .filter((p) => p.evas.length > 0)
  .map((p): [number, string] => [p.evas.find((e) => legacyEvas.has(e)) ?? p.evas[0]!, p.name]);
const currentKeys = new Set(current.map(([, name]) => searchName(name)));
// Names from the 2020 list stay as long as OpenStation has no station with the same comparison name: stations
// it does not list (private and light rail) and older spellings that tickets still print ("Berlin Hbf",
// "Frankfurt(M)Ostendstraße"; OpenStation: "Berlin Hauptbahnhof", "Frankfurt (Main) Ostendstraße").
const fallback = legacy.stations.filter(([, name]) => !currentKeys.has(searchName(name)));

const rows = [...current, ...fallback];
const problems = [
  rows.length < MIN_STATIONS && `only ${rows.length} stations`,
  rows.some(([eva, name]) => !Number.isInteger(eva) || eva <= 0 || !name) &&
    'entries without EVA number or name',
  new Set(rows.map(([, name]) => searchName(name))).size !== rows.length && 'names that match ambiguously',
].filter(Boolean);
if (problems.length) throw new Error(problems.join(', '));

const stations = rows.sort((a, b) => a[1].localeCompare(b[1], 'de'));
const out = {
  sources: [
    {
      source: 'OpenStation, DB InfraGO AG (NeTEx)',
      sourceUrl: 'https://github.com/dbinfrago/openstation-docs',
      license: 'CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/',
      attribution: 'DB InfraGO AG',
      stand: published.slice(0, 10),
      count: current.length,
    },
    {
      source: legacy.source,
      sourceUrl: legacy.sourceUrl,
      license: legacy.license,
      attribution: legacy.attribution,
      stand: legacy.stand,
      count: fallback.length,
    },
  ],
  fetchedAt: new Date().toISOString().slice(0, 10),
  count: stations.length,
  fields: ['eva', 'name'],
  stations,
};
writeFileSync(new URL('../assets/stations/stations.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(
  `${stations.length} stations written (OpenStation ${published}: ${current.length}, 2020 list: ${fallback.length})`,
);
