/**
 * Content of data.json in the backup. A booking contains its journeys, legs, evidence and documents,
 * so that restoring does not need to carry over database IDs.
 *
 * New fields or tables: bump BACKUP_VERSION and convert the old shape in `migrate`.
 */

export const BACKUP_FORMAT = 'pluszwanzig-backup';
export const BACKUP_VERSION = 1;

export interface BackupDocument {
  kind: 'original-pdf';
  /** Name of the file in the archive (export) or URI on the device (database). */
  file: string;
  sha256: string;
  barcodeRaw: Uint8Array | null;
  importedAt: string;
}

export interface BackupLeg {
  position: number;
  category: string;
  number: string;
  departureName: string | null;
  departureEva: number | null;
  departurePlanned: string | null;
  departurePlatform: string | null;
  arrivalName: string | null;
  arrivalEva: number | null;
  arrivalPlanned: string | null;
  arrivalPlatform: string | null;
  trainBound: boolean;
  coach: string | null;
  seat: string | null;
  reservationNumber: string | null;
  sources: Record<string, string>;
}

export interface BackupEvidence {
  kind: 'note' | 'photo' | 'screenshot';
  file: string | null;
  text: string | null;
  recordedAt: string;
  delayMinutes: number | null;
  cancelled: boolean;
}

export interface BackupJourney {
  fromName: string;
  fromEva: number | null;
  toName: string;
  toEva: number | null;
  via: string | null;
  offer: string | null;
  travelClass: number | null;
  discount: string | null;
  printedValidFrom: string;
  printedValidUntil: string;
  travelDate: string;
  status: 'planned' | 'released' | 'redeemed';
  releaseReason:
    'delay20' | 'cancelled' | 'missedConnection' | 'earlyDeparture' | 'goodwill' | 'other' | null;
  releaseDate: string | null;
  releaseAutomatic: boolean | null;
  redeemedAt: string | null;
  redeemedPrevious: 'planned' | 'released' | null;
  delayRuleQuote: string | null;
  lastOpenedAt: string | null;
  sources: Record<string, string>;
  createdAt: string;
  legs: BackupLeg[];
  evidence: BackupEvidence[];
}

export interface BackupBooking {
  orderNumber: string | null;
  ticketCode: string | null;
  bookedAt: string | null;
  totalPriceCents: number | null;
  travelerName: string | null;
  importSource: 'pdf-share' | 'pdf-picker' | 'manual';
  sources: Record<string, string>;
  createdAt: string;
  documents: BackupDocument[];
  journeys: BackupJourney[];
}

export interface BackupData {
  format: typeof BACKUP_FORMAT;
  version: number;
  createdAt: string;
  settings: Record<string, unknown>;
  /** Every file in the archive with its checksum. */
  files: { name: string; sha256: string }[];
  bookings: BackupBooking[];
}

export class BackupFormatError extends Error {}
export class BackupTooNewError extends Error {}

/** JSON form: raw bytes as Base64. */
export function serialize(data: BackupData, toBase64: (b: Uint8Array) => string): string {
  return JSON.stringify(data, (_key, value: unknown) =>
    value instanceof Uint8Array ? { base64: toBase64(value) } : value,
  );
}

/** Reads data.json, converts older versions and checks every field. */
export function parse(json: string, fromBase64: (s: string) => Uint8Array): BackupData {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new BackupFormatError('data.json is not JSON');
  }
  const o = obj(raw, 'Backup');
  if (o.format !== BACKUP_FORMAT) throw new BackupFormatError('Not a +20 backup');
  const version = int(o.version, 'version');
  if (version > BACKUP_VERSION) throw new BackupTooNewError(`Backup version ${version}`);
  return check(migrate(o, version), fromBase64);
}

/**
 * Bring older shapes up to the current one (so far there is only version 1).
 * Backups from pre-release versions may contain bookings from the removed screenshot import:
 * the journey is kept as "typed in", the screenshot is not carried over. Settings that no longer exist
 * (notifications, adjustable deadlines) are dropped.
 */
function migrate(o: Record<string, unknown>, version: number): Record<string, unknown> {
  if (version < 1) throw new BackupFormatError(`Unknown version ${version}`);
  if (o.settings && typeof o.settings === 'object') {
    const {
      reminders: _r,
      usableYears: _u,
      soonDays: _s,
      ...settings
    } = o.settings as Record<string, unknown>;
    o = { ...o, settings };
  }
  if (!Array.isArray(o.bookings)) return o;
  const bookings = o.bookings.map((b: unknown) => {
    if (typeof b !== 'object' || b === null) return b;
    const x = b as Record<string, unknown>;
    return {
      ...x,
      // Evidence from the removed online lookup (kind "api") is not carried over.
      journeys: Array.isArray(x.journeys)
        ? x.journeys.map((j: unknown) => {
            const y = j as Record<string, unknown> | null;
            return y && Array.isArray(y.evidence)
              ? {
                  ...y,
                  evidence: y.evidence.filter(
                    (e: unknown) => (e as { kind?: unknown } | null)?.kind !== 'api',
                  ),
                }
              : j;
          })
        : x.journeys,
      importSource: x.importSource === 'screenshot' ? 'manual' : x.importSource,
      documents: Array.isArray(x.documents)
        ? x.documents.filter((d: unknown) => (d as { kind?: unknown } | null)?.kind !== 'screenshot')
        : x.documents,
    };
  });
  return { ...o, bookings };
}

function check(o: Record<string, unknown>, fromBase64: (s: string) => Uint8Array): BackupData {
  const bytes = (v: unknown, at: string): Uint8Array | null => {
    if (v === null) return null;
    const b64 = obj(v, at).base64;
    if (typeof b64 !== 'string') throw new BackupFormatError(`${at}: Base64 expected`);
    return fromBase64(b64);
  };
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: str(o.createdAt, 'createdAt'),
    settings: obj(o.settings, 'settings'),
    files: arr(o.files, 'files').map((f, i) => {
      const x = obj(f, `files[${i}]`);
      return { name: str(x.name, `files[${i}].name`), sha256: str(x.sha256, `files[${i}].sha256`) };
    }),
    bookings: arr(o.bookings, 'bookings').map((b, bi) => {
      const at = `bookings[${bi}]`;
      const x = obj(b, at);
      return {
        orderNumber: strOrNull(x.orderNumber, `${at}.orderNumber`),
        ticketCode: strOrNull(x.ticketCode, `${at}.ticketCode`),
        bookedAt: strOrNull(x.bookedAt, `${at}.bookedAt`),
        totalPriceCents: intOrNull(x.totalPriceCents, `${at}.totalPriceCents`),
        travelerName: strOrNull(x.travelerName, `${at}.travelerName`),
        importSource: oneOf(x.importSource, ['pdf-share', 'pdf-picker', 'manual'] as const, at),
        sources: sources(x.sources, `${at}.sources`),
        createdAt: str(x.createdAt, `${at}.createdAt`),
        documents: arr(x.documents, `${at}.documents`).map((d, di) => {
          const dat = `${at}.documents[${di}]`;
          const y = obj(d, dat);
          return {
            kind: oneOf(y.kind, ['original-pdf'] as const, dat),
            file: str(y.file, `${dat}.file`),
            sha256: str(y.sha256, `${dat}.sha256`),
            barcodeRaw: bytes(y.barcodeRaw, `${dat}.barcodeRaw`),
            importedAt: str(y.importedAt, `${dat}.importedAt`),
          };
        }),
        journeys: arr(x.journeys, `${at}.journeys`).map((j, ji) => journeyOf(j, `${at}.journeys[${ji}]`)),
      };
    }),
  };
}

function journeyOf(v: unknown, at: string): BackupJourney {
  const x = obj(v, at);
  return {
    fromName: str(x.fromName, `${at}.fromName`),
    fromEva: intOrNull(x.fromEva, `${at}.fromEva`),
    toName: str(x.toName, `${at}.toName`),
    toEva: intOrNull(x.toEva, `${at}.toEva`),
    via: strOrNull(x.via, `${at}.via`),
    offer: strOrNull(x.offer, `${at}.offer`),
    travelClass: intOrNull(x.travelClass, `${at}.travelClass`),
    discount: strOrNull(x.discount, `${at}.discount`),
    printedValidFrom: str(x.printedValidFrom, `${at}.printedValidFrom`),
    printedValidUntil: str(x.printedValidUntil, `${at}.printedValidUntil`),
    travelDate: str(x.travelDate, `${at}.travelDate`),
    status: oneOf(x.status, ['planned', 'released', 'redeemed'] as const, at),
    releaseReason:
      x.releaseReason === null
        ? null
        : oneOf(
            x.releaseReason,
            ['delay20', 'cancelled', 'missedConnection', 'earlyDeparture', 'goodwill', 'other'] as const,
            at,
          ),
    releaseDate: strOrNull(x.releaseDate, `${at}.releaseDate`),
    releaseAutomatic: x.releaseAutomatic === null ? null : bool(x.releaseAutomatic, `${at}.releaseAutomatic`),
    redeemedAt: strOrNull(x.redeemedAt, `${at}.redeemedAt`),
    redeemedPrevious:
      x.redeemedPrevious === null ? null : oneOf(x.redeemedPrevious, ['planned', 'released'] as const, at),
    delayRuleQuote: strOrNull(x.delayRuleQuote, `${at}.delayRuleQuote`),
    lastOpenedAt: strOrNull(x.lastOpenedAt, `${at}.lastOpenedAt`),
    sources: sources(x.sources, `${at}.sources`),
    createdAt: str(x.createdAt, `${at}.createdAt`),
    legs: arr(x.legs, `${at}.legs`).map((l, li) => {
      const lat = `${at}.legs[${li}]`;
      const y = obj(l, lat);
      return {
        position: int(y.position, `${lat}.position`),
        category: str(y.category, `${lat}.category`),
        number: str(y.number, `${lat}.number`),
        departureName: strOrNull(y.departureName, `${lat}.departureName`),
        departureEva: intOrNull(y.departureEva, `${lat}.departureEva`),
        departurePlanned: strOrNull(y.departurePlanned, `${lat}.departurePlanned`),
        departurePlatform: strOrNull(y.departurePlatform, `${lat}.departurePlatform`),
        arrivalName: strOrNull(y.arrivalName, `${lat}.arrivalName`),
        arrivalEva: intOrNull(y.arrivalEva, `${lat}.arrivalEva`),
        arrivalPlanned: strOrNull(y.arrivalPlanned, `${lat}.arrivalPlanned`),
        arrivalPlatform: strOrNull(y.arrivalPlatform, `${lat}.arrivalPlatform`),
        trainBound: bool(y.trainBound, `${lat}.trainBound`),
        coach: strOrNull(y.coach, `${lat}.coach`),
        seat: strOrNull(y.seat, `${lat}.seat`),
        reservationNumber: strOrNull(y.reservationNumber, `${lat}.reservationNumber`),
        sources: sources(y.sources, `${lat}.sources`),
      };
    }),
    evidence: arr(x.evidence, `${at}.evidence`).map((e, ei) => {
      const eat = `${at}.evidence[${ei}]`;
      const y = obj(e, eat);
      return {
        kind: oneOf(y.kind, ['note', 'photo', 'screenshot'] as const, eat),
        file: strOrNull(y.file, `${eat}.file`),
        text: strOrNull(y.text, `${eat}.text`),
        recordedAt: str(y.recordedAt, `${eat}.recordedAt`),
        delayMinutes: intOrNull(y.delayMinutes, `${eat}.delayMinutes`),
        cancelled: bool(y.cancelled, `${eat}.cancelled`),
      };
    }),
  };
}

function fail(at: string, what: string): never {
  throw new BackupFormatError(`${at}: ${what} expected`);
}
function obj(v: unknown, at: string): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : fail(at, 'object');
}
function arr(v: unknown, at: string): unknown[] {
  return Array.isArray(v) ? v : fail(at, 'list');
}
function str(v: unknown, at: string): string {
  return typeof v === 'string' ? v : fail(at, 'text');
}
function strOrNull(v: unknown, at: string): string | null {
  return v === null ? null : str(v, at);
}
function int(v: unknown, at: string): number {
  return typeof v === 'number' && Number.isSafeInteger(v) ? v : fail(at, 'integer');
}
function intOrNull(v: unknown, at: string): number | null {
  return v === null ? null : int(v, at);
}
function bool(v: unknown, at: string): boolean {
  return typeof v === 'boolean' ? v : fail(at, 'boolean');
}
function oneOf<T extends string>(v: unknown, values: readonly T[], at: string): T {
  return values.includes(v as T) ? (v as T) : fail(at, values.join('|'));
}
function sources(v: unknown, at: string): Record<string, string> {
  const o = obj(v, at);
  for (const [k, s] of Object.entries(o)) str(s, `${at}.${k}`);
  return o as Record<string, string>;
}
