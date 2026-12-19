/**
 * "Backup" use case: everything encrypted into one file, and back.
 *
 * Export:  read the database, list files with checksums, write data.json + files encrypted.
 * Import:  decrypt and fully verify (into an empty folder), compare checksums,
 *          determine new bookings, copy files, insert everything in one transaction.
 *          If anything fails before inserting, the stored data stays unchanged.
 */
import type { LocalDateTime } from '@pluszwanzig/domain';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  BackupFormatError,
  parse,
  serialize,
  type BackupBooking,
  type BackupData,
} from './format';

export interface BackupRepository {
  /** All bookings; `file` values are URIs on the device. */
  readAll(): Promise<BackupBooking[]>;
  readSettings(): Promise<Record<string, unknown>>;
  /** Existing bookings for matching. */
  existing(): Promise<ExistingBooking[]>;
  /** Inserts bookings (with device URIs) and optionally settings in one transaction. */
  insertAll(bookings: BackupBooking[], settings: Record<string, unknown> | null): Promise<void>;
}

export interface ExistingBooking {
  orderNumber: string | null;
  ticketCode: string | null;
  journeys: { fromName: string; toName: string; travelDate: string; trains: string[] }[];
}

export interface BackupFiles {
  exists(uri: string): boolean;
  sha256(uri: string): Promise<string>;
  /** New, empty folder in the cache. */
  makeTempDir(): string;
  /** File in a folder: folder + "/" + relative name. */
  child(dirUri: string, name: string): string;
  readText(uri: string): Promise<string>;
  copyInto(dir: 'tickets' | 'evidence', srcUri: string, extension: string): Promise<string>;
  delete(uri: string): void;
  deleteDir(uri: string): void;
  /** Target for the export file; older exports in the cache are deleted. */
  exportTarget(fileName: string): string;
}

export interface BackupCrypto {
  create(
    password: string,
    dataJson: string,
    files: { name: string; uri: string }[],
    outUri: string,
  ): Promise<number>;
  /** Errors: WrongPasswordError, ForeignFileError, CorruptBackupError. */
  open(password: string, uri: string, outDirUri: string): Promise<void>;
}

export interface BackupDeps {
  repo: BackupRepository;
  files: BackupFiles;
  crypto: BackupCrypto;
  clock: { nowBerlin(): LocalDateTime; nowIso(): string };
  base64: { encode(b: Uint8Array): string; decode(s: string): Uint8Array };
}

export class WrongPasswordError extends Error {}
export class ForeignFileError extends Error {}
export class CorruptBackupError extends Error {}
export class PasswordTooShortError extends Error {}
export class MissingFileError extends Error {}

export const MIN_PASSWORD_LENGTH = 8;

export interface ExportResult {
  uri: string;
  bytes: number;
  journeys: number;
}

export interface RestoreResult {
  /** Newly added journeys. */
  added: number;
  /** Journeys that already existed. */
  skipped: number;
  settingsRestored: boolean;
}

export async function exportBackup(deps: BackupDeps, password: string): Promise<ExportResult> {
  if (password.length < MIN_PASSWORD_LENGTH) throw new PasswordTooShortError();
  const stored = await deps.repo.readAll();
  const files: { name: string; uri: string; sha256: string }[] = [];

  /** Neutral names in the archive, independent of the file names on the device. */
  const add = async (dir: 'tickets' | 'evidence', uri: string): Promise<string> => {
    if (!deps.files.exists(uri)) throw new MissingFileError(uri);
    const name = `files/${dir}/${dir[0]}${files.length + 1}.${extensionOf(uri)}`;
    files.push({ name, uri, sha256: await deps.files.sha256(uri) });
    return name;
  };

  const bookings: BackupBooking[] = [];
  for (const b of stored) {
    const documents = [];
    for (const d of b.documents) documents.push({ ...d, file: await add('tickets', d.file) });
    const journeys = [];
    for (const j of b.journeys) {
      const evidence = [];
      for (const e of j.evidence)
        evidence.push({ ...e, file: e.file ? await add('evidence', e.file) : null });
      journeys.push({ ...j, evidence });
    }
    bookings.push({ ...b, documents, journeys });
  }

  const data: BackupData = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: deps.clock.nowIso(),
    settings: await deps.repo.readSettings(),
    files: files.map(({ name, sha256 }) => ({ name, sha256 })),
    bookings,
  };
  const date = deps.clock.nowBerlin().slice(0, 10);
  const uri = deps.files.exportTarget(`plus20-backup-${date}.plus20`);
  const bytes = await deps.crypto.create(
    password,
    serialize(data, deps.base64.encode),
    files.map(({ name, uri: u }) => ({ name, uri: u })),
    uri,
  );
  return { uri, bytes, journeys: bookings.reduce((n, b) => n + b.journeys.length, 0) };
}

export async function restoreBackup(deps: BackupDeps, password: string, uri: string): Promise<RestoreResult> {
  const dir = deps.files.makeTempDir();
  const copied: string[] = [];
  try {
    await deps.crypto.open(password, uri, dir);
    const data = parse(await deps.files.readText(deps.files.child(dir, 'data.json')), deps.base64.decode);
    await verifyFiles(deps, dir, data);

    const existing = await deps.repo.existing();
    const plan = planRestore(data.bookings, existing);

    // Copy files into the app folders and replace the archive names with device URIs.
    const place = async (target: 'tickets' | 'evidence', name: string): Promise<string> => {
      const stored = await deps.files.copyInto(target, deps.files.child(dir, name), extensionOf(name));
      copied.push(stored);
      return stored;
    };
    const bookings: BackupBooking[] = [];
    for (const b of plan.add) {
      const documents = [];
      for (const d of b.documents) documents.push({ ...d, file: await place('tickets', d.file) });
      const journeys = [];
      for (const j of b.journeys) {
        const evidence = [];
        for (const e of j.evidence)
          evidence.push({ ...e, file: e.file ? await place('evidence', e.file) : null });
        journeys.push({ ...j, evidence });
      }
      bookings.push({ ...b, documents, journeys });
    }

    const settingsRestored = existing.length === 0;
    await deps.repo.insertAll(bookings, settingsRestored ? data.settings : null);
    return {
      added: plan.add.reduce((n, b) => n + b.journeys.length, 0),
      skipped: plan.skip.reduce((n, b) => n + b.journeys.length, 0),
      settingsRestored,
    };
  } catch (e) {
    for (const c of copied) deps.files.delete(c);
    throw e;
  } finally {
    deps.files.deleteDir(dir);
  }
}

/** Every listed file must be present with a matching checksum; this keeps the original PDF unchanged. */
async function verifyFiles(deps: BackupDeps, dir: string, data: BackupData): Promise<void> {
  const listed = new Map(data.files.map((f) => [f.name, f.sha256]));
  for (const [name, sha] of listed) {
    const uri = deps.files.child(dir, name);
    if (!deps.files.exists(uri) || (await deps.files.sha256(uri)) !== sha) {
      throw new CorruptBackupError(`File ${name} is missing or modified`);
    }
  }
  for (const b of data.bookings) {
    for (const d of b.documents) {
      if (listed.get(d.file) !== d.sha256) throw new CorruptBackupError(`Document ${d.file} does not match`);
    }
    for (const j of b.journeys) {
      for (const e of j.evidence) {
        if (e.file && !listed.has(e.file)) throw new CorruptBackupError(`Evidence ${e.file} is missing`);
      }
    }
  }
}

/**
 * Only add, never overwrite: a booking already exists if it has the same order number or the same
 * ticket code; without both (typed in), if it has the same route, travel date and trains.
 */
export function planRestore(
  bookings: BackupBooking[],
  existing: ExistingBooking[],
): { add: BackupBooking[]; skip: BackupBooking[] } {
  const orders = new Set(existing.map((e) => e.orderNumber).filter((v): v is string => !!v));
  const codes = new Set(existing.map((e) => e.ticketCode).filter((v): v is string => !!v));
  const trips = new Set(existing.flatMap((e) => e.journeys.map(tripKey)));
  const add: BackupBooking[] = [];
  const skip: BackupBooking[] = [];
  for (const b of bookings) {
    const known =
      (b.orderNumber && orders.has(b.orderNumber)) ||
      (b.ticketCode && codes.has(b.ticketCode)) ||
      (!b.orderNumber &&
        !b.ticketCode &&
        b.journeys.length > 0 &&
        b.journeys.every((j) =>
          trips.has(
            tripKey({
              fromName: j.fromName,
              toName: j.toName,
              travelDate: j.travelDate,
              trains: [...j.legs]
                .sort((x, y) => x.position - y.position)
                .map((l) => `${l.category} ${l.number}`),
            }),
          ),
        ));
    (known ? skip : add).push(b);
    // Do not add anything twice within the backup either.
    if (!known) {
      if (b.orderNumber) orders.add(b.orderNumber);
      if (b.ticketCode) codes.add(b.ticketCode);
    }
  }
  return { add, skip };
}

const tripKey = (j: ExistingBooking['journeys'][number]): string =>
  [j.fromName, j.toName, j.travelDate, j.trains.join(',')].join('|');

function extensionOf(uri: string): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(uri);
  if (!m) throw new BackupFormatError(`File extension missing: ${uri}`);
  return m[1]!.toLowerCase();
}
