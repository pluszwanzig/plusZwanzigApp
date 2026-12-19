import { localDate, localDateTime, type LocalDate } from '@pluszwanzig/domain';
import type { Field, LegDraft, StopDraft, TicketDraft } from '../types.ts';

/**
 * Reads the text layer of a DB PDF in the "Online-Ticket" layout.
 *
 * Different PDF readers arrange the text differently (tables row- or column-wise,
 * columns separated by several spaces or line breaks). The parser therefore relies
 * on the fixed labels of the layout, not on the order of the lines.
 */
export function parseTicketText(input: string): TicketDraft {
  const lines = normalize(input).split('\n');
  const trimmed = lines.map((l) => l.trim());
  const flat = trimmed.filter(Boolean).join('\n');
  const draft: TicketDraft = { layout: 'unknown', legs: [], warnings: [] };

  if (!/Online-Ticket/.test(flat) || !/Auftragsnummer:\s*\d/.test(flat)) return draft;
  draft.layout = 'online-ticket';

  const warn = (msg: string): void => {
    draft.warnings.push(msg);
  };
  const match = (re: RegExp): RegExpExecArray | null => re.exec(flat);

  let m = match(/Auftragsnummer:\s*(\d{6,})/);
  if (m) draft.orderNumber = field(m[1]!);
  else warn('Order number not found');

  m = match(/Ticketcode:\s*([A-Z0-9]{6,12})\b/);
  if (m) draft.ticketCode = field(m[1]!);
  else warn('Ticket code not found');

  m = match(/Gebucht am (\d{2}\.\d{2}\.\d{4}) um (\d{2}:\d{2}) Uhr/);
  if (m) draft.bookedAt = field(localDateTime(germanDate(m[1]!), m[2]!));

  m = match(/Gesamtpreis\s+(\d{1,6}),(\d{2})\s*(?:€|EUR)/);
  if (m) draft.totalPriceCents = field(Number(m[1]) * 100 + Number(m[2]));
  else warn('Price not found');

  const name = travelerName(trimmed);
  if (name) draft.travelerName = field(name);

  m = match(
    /Gültigkeit:\s*(\d{2}\.\d{2}\.\d{4}) (\d{2}:\d{2}) Uhr bis (\d{2}\.\d{2}\.\d{4}) (\d{2}:\d{2}) Uhr/,
  );
  if (m) {
    draft.validFrom = field(localDateTime(germanDate(m[1]!), m[2]!));
    draft.validUntil = field(localDateTime(germanDate(m[3]!), m[4]!));
  } else warn('Validity not found');

  m = match(/^(.+?) \((?:Einfache Fahrt|Hin- und Rückfahrt|Hinfahrt|Rückfahrt)\)$/m);
  if (m) draft.offer = field(m[1]!);
  else warn('Offer not found');

  m = match(/^Klasse\s+([12])\. Klasse$/m);
  if (m) draft.travelClass = field(m[1] === '1' ? 1 : 2);
  else warn('Class not found');

  m = match(/\bmit \d+ (BC ?\d+(?: First)?)\b/);
  if (m) draft.discount = field(m[1]!.replace(/\s+/g, ''));

  const via = viaText(trimmed);
  if (via) draft.via = field(via);

  const bound = match(/^Zugbindung\s+([A-Z]{1,5}) ?(\d{1,6}), (\d{2}:\d{2}) Uhr am (\d{2}\.\d{2}\.\d{4})$/m);
  const travelDateText = bound?.[4] ?? match(/Einfache Fahrt am (\d{2}\.\d{2}\.\d{4})/)?.[1];
  const travelDate = travelDateText ? germanDate(travelDateText) : undefined;
  if (travelDate) draft.travelDate = field(travelDate);
  else warn('Travel date not found');

  draft.legs = travelDate ? parseConnection(trimmed, travelDate, warn) : [];
  if (draft.legs.length === 0) warn('Connection not found');
  if (bound) {
    for (const leg of draft.legs) {
      if (leg.category.value === bound[1] && leg.number.value === bound[2]) leg.trainBound = field(true);
    }
    if (draft.legs.length > 1) warn('Train binding not checked for multiple trains');
  }

  const route = routeLine(lines);
  const first = draft.legs[0]?.departure?.station?.value;
  const last = draft.legs[draft.legs.length - 1]?.arrival?.station?.value;
  const split = route ? splitRoute(route, first, last) : undefined;
  if (split) {
    draft.from = field(split[0]);
    draft.to = field(split[1]);
  } else warn(`Route cannot be split unambiguously${route ? `: "${route.trim()}"` : ''}`);

  m = match(/Bei einer zu erwartenden Verspätung ab 20 Minuten[\s\S]*?aufgehoben\./);
  if (m) draft.delayRuleQuote = field(m[0].replace(/\s+/g, ' '));

  return draft;
}

const field = <T>(value: T): Field<T> => ({ value, source: 'pdf-text' });

function normalize(s: string): string {
  return s.replace(/\r\n?/g, '\n').replace(/[   ]/g, ' ').replace(/\f/g, '\n');
}

/** "19.12.2026" → "2026-12-19" */
function germanDate(s: string): LocalDate {
  const [d, m, y] = s.split('.').map(Number);
  return localDate(y!, m!, d!);
}

/** The line before "Auftragsnummer:", if it looks like a name. */
function travelerName(trimmed: string[]): string | undefined {
  const nonEmpty = trimmed.filter(Boolean);
  const i = nonEmpty.findIndex((l) => l.startsWith('Auftragsnummer:'));
  const prev = i > 0 ? nonEmpty[i - 1] : undefined;
  if (!prev || prev === 'Zangenabdruck') return undefined;
  return /^\p{L}[\p{L} .'-]*\p{L}$/u.test(prev) ? prev.replace(/\s+/g, ' ') : undefined;
}

const LABEL_RE = /^(Zugbindung|Eine Stornierung|Gesamtpreis|Klasse|Reisender|Einfache Fahrt)\b/;

/** "Via:" including wrapped continuation lines. */
function viaText(trimmed: string[]): string | undefined {
  const i = trimmed.findIndex((l) => l.startsWith('Via:'));
  if (i < 0) return undefined;
  let via = trimmed[i]!.slice(4).trim();
  for (let j = i + 1; j < trimmed.length; j++) {
    const l = trimmed[j]!;
    if (!l || LABEL_RE.test(l)) break;
    via += l;
  }
  // The via code contains no spaces; some PDF readers insert them
  via = via.replace(/\s+/g, '');
  return via || undefined;
}

/** Text after "Einfache Fahrt" in the route header line, with spaces preserved. */
function routeLine(lines: string[]): string | undefined {
  for (const l of lines) {
    const m = /^\s*Einfache Fahrt\s(.+)$/.exec(l);
    if (m && !/^\s*am \d/.test(m[1]!)) return m[1];
  }
  return undefined;
}

const squash = (s: string): string => s.trim().replace(/\s+/g, ' ');

function splitRoute(route: string, first?: string, last?: string): [string, string] | undefined {
  const cols = route.trim().split(/\s{2,}/);
  if (cols.length === 2) return [squash(cols[0]!), squash(cols[1]!)];
  if (first && last && squash(route) === `${first} ${last}`) return [first, last];
  return undefined;
}

interface Stop {
  station: string;
  date: string; // "19.12."
  dir: 'ab' | 'an';
  time: string;
  platform?: string;
}

const PLATFORM = /^\d{1,3}[a-zA-Z]?$/;
const PRODUCT = /^([A-Z]{1,5}) (\d{1,6})\b/;

/** Table "Ihre Reiseverbindung": stops, times, platforms, trains, reservation. */
function parseConnection(trimmed: string[], travelDate: LocalDate, warn: (m: string) => void): LegDraft[] {
  const start = trimmed.findIndex((l) => /^Halt\s+Datum\s+Zeit/.test(l));
  if (start < 0) return [];
  let end = trimmed.findIndex((l, i) => i > start && /^Wichtige Nutzungshinweise/.test(l));
  if (end < 0) end = trimmed.length;
  const section = trimmed.slice(start + 1, end).filter(Boolean);

  const { stops, products } = rowsMode(section) ?? columnsMode(section);
  const deps = stops.filter((s) => s.dir === 'ab');
  const arrs = stops.filter((s) => s.dir === 'an');
  if (deps.length === 0 || deps.length !== arrs.length || products.length !== deps.length) {
    if (stops.length > 0) warn('Connection not fully readable');
    return [];
  }

  const year = Number(travelDate.slice(0, 4));
  const travelMonth = Number(travelDate.slice(5, 7));
  const toDateTime = (s: Stop): string => {
    const [d, m] = s.date.split('.').map(Number);
    const y = m! < travelMonth ? year + 1 : year; // journey across the turn of the year
    return localDateTime(localDate(y, m!, d!), s.time);
  };
  const stopDraft = (s: Stop): StopDraft => ({
    station: field(s.station),
    time: field(toDateTime(s)),
    ...(s.platform ? { platform: field(s.platform) } : {}),
  });

  const legs: LegDraft[] = deps.map((dep, i) => ({
    category: field(products[i]![0]),
    number: field(products[i]![1]),
    departure: stopDraft(dep),
    arrival: stopDraft(arrs[i]!),
  }));

  const text = section.join('\n');
  const seat = /Wg\. ?(\w+), Pl\. ?(\d+(?:, ?\d+)*)/.exec(text);
  const resNo = /Res\.-Nr\.([\s\S]*)/.exec(text)?.[1]?.match(/\b(\d{9,15})\b/)?.[1];
  if (seat || resNo) {
    if (legs.length === 1) {
      const leg = legs[0]!;
      if (seat) {
        leg.coach = field(seat[1]!);
        leg.seat = field(seat[2]!.replace(/\s+/g, ''));
      }
      if (resNo) leg.reservationNumber = field(resNo);
    } else warn('Reservation not assigned for multiple trains');
  }
  return legs;
}

/** One line per stop: "Köln Hbf   03.03.   ab 08:05 4   IC 2012 …" */
function rowsMode(section: string[]): { stops: Stop[]; products: [string, string][] } | undefined {
  const row =
    /^(.+?)\s{2,}(\d{2}\.\d{2}\.)\s+(ab|an) (\d{2}:\d{2})(?:\s+(\d{1,3}[a-zA-Z]?)(?=\s|$))?(?:\s+([A-Z]{1,5} \d{1,6})\b)?/;
  const stops: Stop[] = [];
  const products: [string, string][] = [];
  for (const l of section) {
    const m = row.exec(l);
    if (!m) continue;
    stops.push({
      station: squash(m[1]!),
      date: m[2]!,
      dir: m[3] as 'ab' | 'an',
      time: m[4]!,
      ...(m[5] ? { platform: m[5] } : {}),
    });
    const p = m[6] ? PRODUCT.exec(m[6]) : null;
    if (p) products.push([p[1]!, p[2]!]);
  }
  return stops.length >= 2 ? { stops, products } : undefined;
}

/** Column-wise: first all stops, then all dates, times, platforms, then the trains. */
function columnsMode(section: string[]): { stops: Stop[]; products: [string, string][] } {
  const isDate = (l: string): boolean => /^\d{2}\.\d{2}\.$/.test(l);
  const firstDate = section.findIndex(isDate);
  if (firstDate < 1) return { stops: [], products: [] };
  const stations = section.slice(0, firstDate).map(squash);
  const rest = section.slice(firstDate);
  const dates = rest.filter(isDate);
  const times = rest.map((l) => /^(ab|an) (\d{2}:\d{2})$/.exec(l)).filter((m) => m !== null);
  const lastTime = rest.findIndex((l, i) => /^(ab|an) /.test(l) && !/^(ab|an) /.test(rest[i + 1] ?? ''));
  const platforms: string[] = [];
  for (let i = lastTime + 1; i < rest.length && PLATFORM.test(rest[i]!); i++) platforms.push(rest[i]!);
  const products = rest
    .map((l) => PRODUCT.exec(l))
    .filter((m) => m !== null)
    .map((m): [string, string] => [m[1]!, m[2]!]);

  if (stations.length !== dates.length || stations.length !== times.length)
    return { stops: [], products: [] };
  const stops = stations.map((station, i): Stop => {
    const platform = platforms.length === stations.length ? platforms[i] : undefined;
    return {
      station,
      date: dates[i]!,
      dir: times[i]![1] as 'ab' | 'an',
      time: times[i]![2]!,
      ...(platform ? { platform } : {}),
    };
  });
  return { stops, products };
}
