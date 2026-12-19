import { beforeEach, describe, expect, it } from 'vitest';
import { fromBase64, toBase64 } from '../../lib/base64';
import {
  CorruptBackupError,
  exportBackup,
  MissingFileError,
  PasswordTooShortError,
  planRestore,
  restoreBackup,
  WrongPasswordError,
  type BackupDeps,
  type ExistingBooking,
} from './backup';
import {
  BackupFormatError,
  BackupTooNewError,
  parse,
  type BackupBooking,
  type BackupJourney,
} from './format';

const journeyOf = (over: Partial<BackupJourney> = {}): BackupJourney => ({
  fromName: 'Köln Hbf',
  fromEva: 8000207,
  toName: 'Münster(Westf)Hbf',
  toEva: 8000263,
  via: null,
  offer: 'Super Sparpreis',
  travelClass: 2,
  discount: null,
  printedValidFrom: '2026-12-19T00:00',
  printedValidUntil: '2026-12-20T10:00',
  travelDate: '2026-12-19',
  status: 'released',
  releaseReason: 'delay20',
  releaseDate: '2026-12-19',
  releaseAutomatic: false,
  redeemedAt: null,
  redeemedPrevious: null,
  delayRuleQuote: 'Bei einer zu erwartenden Verspätung …',
  lastOpenedAt: null,
  sources: { fromName: 'pdf-text' },
  createdAt: '2026-12-01T10:00:00+01:00',
  legs: [
    {
      position: 0,
      category: 'IC',
      number: '2012',
      departureName: 'Köln Hbf',
      departureEva: 8000207,
      departurePlanned: '2026-12-19T08:00:00+01:00',
      departurePlatform: '5',
      arrivalName: 'Münster(Westf)Hbf',
      arrivalEva: 8000263,
      arrivalPlanned: '2026-12-19T10:00:00+01:00',
      arrivalPlatform: '2',
      trainBound: true,
      coach: '2',
      seat: '105',
      reservationNumber: null,
      sources: {},
    },
  ],
  evidence: [
    {
      kind: 'photo',
      file: 'doc://evidence/photo.jpg',
      text: 'Anzeigetafel',
      recordedAt: '2026-12-19T08:05:00+01:00',
      delayMinutes: 25,
      cancelled: false,
    },
    {
      kind: 'note',
      file: null,
      text: 'Durchsage',
      recordedAt: '2026-12-19T08:06:00+01:00',
      delayMinutes: null,
      cancelled: false,
    },
  ],
  ...over,
});

const bookingOf = (over: Partial<BackupBooking> = {}): BackupBooking => ({
  orderNumber: '100200300400',
  ticketCode: 'ABC123',
  bookedAt: '2026-12-01T09:00:00+01:00',
  totalPriceCents: 1799,
  travelerName: 'Erika Mustermann',
  importSource: 'pdf-share',
  sources: {},
  createdAt: '2026-12-01T10:00:00+01:00',
  documents: [
    {
      kind: 'original-pdf',
      file: 'doc://tickets/ticket.pdf',
      sha256: 'sha:pdf-bytes',
      barcodeRaw: new Uint8Array([1, 2, 255]),
      importedAt: '2026-12-01T10:00:00+01:00',
    },
  ],
  journeys: [journeyOf()],
  ...over,
});

/** Encrypted files, shared by all "devices" (like a file that gets passed on). */
const sealed = new Map<string, { password: string; json: string; files: Map<string, string> }>();

/** A "file" is a text; its checksum is "sha:" + content. */
interface World {
  deps: BackupDeps;
  disk: Map<string, string>;
  db: { bookings: BackupBooking[]; settings: Record<string, unknown> };
  failInsert(): void;
}

function world(bookings: BackupBooking[] = [], settings: Record<string, unknown> = {}): World {
  const disk = new Map<string, string>([
    ['doc://tickets/ticket.pdf', 'pdf-bytes'],
    ['doc://evidence/photo.jpg', 'jpg-bytes'],
  ]);
  const db = { bookings: structuredClone(bookings), settings: { ...settings } };
  let insertFails = false;
  let n = 0;
  const deps: BackupDeps = {
    repo: {
      readAll: async () => structuredClone(db.bookings),
      readSettings: async () => ({ ...db.settings }),
      existing: async (): Promise<ExistingBooking[]> =>
        db.bookings.map((b) => ({
          orderNumber: b.orderNumber,
          ticketCode: b.ticketCode,
          journeys: b.journeys.map((j) => ({
            fromName: j.fromName,
            toName: j.toName,
            travelDate: j.travelDate,
            trains: j.legs.map((l) => `${l.category} ${l.number}`),
          })),
        })),
      insertAll: async (bs, s) => {
        if (insertFails) throw new Error('database full');
        db.bookings.push(...structuredClone(bs));
        if (s) db.settings = { ...s };
      },
    },
    files: {
      exists: (uri) => disk.has(uri),
      sha256: async (uri) => `sha:${disk.get(uri)}`,
      makeTempDir: () => `tmp://${++n}`,
      child: (dir, name) => `${dir}/${name}`,
      readText: async (uri) => {
        const t = disk.get(uri);
        if (t === undefined) throw new Error(`missing: ${uri}`);
        return t;
      },
      copyInto: async (dir, src, ext) => {
        const uri = `doc://${dir}/copy-${++n}.${ext}`;
        disk.set(uri, disk.get(src)!);
        return uri;
      },
      delete: (uri) => void disk.delete(uri),
      deleteDir: (dir) => {
        for (const k of [...disk.keys()]) if (k.startsWith(`${dir}/`)) disk.delete(k);
      },
      exportTarget: (name) => `cache://backup/${name}`,
    },
    crypto: {
      create: async (password, json, files, out) => {
        sealed.set(out, { password, json, files: new Map(files.map((f) => [f.name, disk.get(f.uri)!])) });
        disk.set(out, 'sealed');
        return json.length;
      },
      open: async (password, uri, dir) => {
        const s = sealed.get(uri);
        if (!s) throw new Error('not a backup file');
        if (s.password !== password) throw new WrongPasswordError();
        disk.set(`${dir}/data.json`, s.json);
        for (const [name, content] of s.files) disk.set(`${dir}/${name}`, content);
      },
    },
    clock: { nowBerlin: () => '2026-12-15T09:30', nowIso: () => '2026-12-15T09:30:00+01:00' },
    base64: { encode: toBase64, decode: fromBase64 },
  };
  return { deps, disk, db, failInsert: () => (insertFails = true) };
}

/** Create a backup on device A; the file is then also on device B. */
async function backupFrom(a: World, b: World): Promise<string> {
  const { uri } = await exportBackup(a.deps, 'secret123');
  b.disk.set(uri, 'sealed');
  return uri;
}

describe('export', () => {
  it('includes all bookings, files with checksums and settings', async () => {
    const a = world([bookingOf()], { language: 'en' });
    let captured = '';
    const create = a.deps.crypto.create;
    a.deps.crypto.create = async (p, json, files, out) => {
      captured = json;
      expect(files.map((f) => f.name)).toEqual(['files/tickets/t1.pdf', 'files/evidence/e2.jpg']);
      return create(p, json, files, out);
    };
    const r = await exportBackup(a.deps, 'secret123');
    expect(r).toMatchObject({ uri: 'cache://backup/plus20-backup-2026-12-15.plus20', journeys: 1 });

    const data = parse(captured, fromBase64);
    expect(data.files).toEqual([
      { name: 'files/tickets/t1.pdf', sha256: 'sha:pdf-bytes' },
      { name: 'files/evidence/e2.jpg', sha256: 'sha:jpg-bytes' },
    ]);
    expect(data.settings).toEqual({ language: 'en' });
    expect(data.bookings[0]!.documents[0]!.barcodeRaw).toEqual(new Uint8Array([1, 2, 255]));
    // no device URIs in the backup
    expect(captured).not.toContain('doc://');
  });

  it('rejects passwords that are too short', async () => {
    await expect(exportBackup(world().deps, '1234567')).rejects.toBeInstanceOf(PasswordTooShortError);
  });

  it('aborts when a file is missing', async () => {
    const a = world([bookingOf()]);
    a.disk.delete('doc://evidence/photo.jpg');
    await expect(exportBackup(a.deps, 'secret123')).rejects.toBeInstanceOf(MissingFileError);
  });
});

describe('restore', () => {
  let a: World;
  beforeEach(() => {
    a = world([bookingOf(), bookingOf({ orderNumber: '999', ticketCode: 'XYZ', documents: [] })], {
      language: 'en',
    });
  });

  it('restores everything on an empty device, with new files of the same content', async () => {
    const b = world();
    b.disk.clear();
    const uri = await backupFrom(a, b);
    const r = await restoreBackup(b.deps, 'secret123', uri);
    expect(r).toEqual({ added: 2, skipped: 0, settingsRestored: true });
    expect(b.db.settings).toEqual({ language: 'en' });
    const doc = b.db.bookings[0]!.documents[0]!;
    expect(b.disk.get(doc.file)).toBe('pdf-bytes');
    expect(doc.sha256).toBe('sha:pdf-bytes');
    expect(doc.barcodeRaw).toEqual(new Uint8Array([1, 2, 255]));
    const photo = b.db.bookings[0]!.journeys[0]!.evidence[0]!;
    expect(b.disk.get(photo.file!)).toBe('jpg-bytes');
    expect(b.db.bookings[0]!.journeys[0]!.evidence[1]!.file).toBeNull();
    // temporary folder is gone
    expect([...b.disk.keys()].some((k) => k.startsWith('tmp://'))).toBe(false);
  });

  it('only adds, overwrites nothing and leaves settings alone', async () => {
    const local = bookingOf({ journeys: [journeyOf({ status: 'planned', releaseReason: null })] });
    const b = world([local], { language: 'de' });
    const uri = await backupFrom(a, b);
    const r = await restoreBackup(b.deps, 'secret123', uri);
    expect(r).toEqual({ added: 1, skipped: 1, settingsRestored: false });
    expect(b.db.bookings).toHaveLength(2);
    expect(b.db.bookings[0]!.journeys[0]!.status).toBe('planned');
    expect(b.db.settings).toEqual({ language: 'de' });
  });

  it('restoring twice creates no duplicates', async () => {
    const b = world();
    const uri = await backupFrom(a, b);
    await restoreBackup(b.deps, 'secret123', uri);
    const files = b.disk.size;
    const r = await restoreBackup(b.deps, 'secret123', uri);
    expect(r).toEqual({ added: 0, skipped: 2, settingsRestored: false });
    expect(b.db.bookings).toHaveLength(2);
    expect(b.disk.size).toBe(files);
  });

  it('wrong password: nothing changed', async () => {
    const b = world([bookingOf({ orderNumber: '1', ticketCode: '1' })], { language: 'de' });
    const uri = await backupFrom(a, b);
    const before = { db: structuredClone(b.db), disk: new Map(b.disk) };
    await expect(restoreBackup(b.deps, 'wrong123', uri)).rejects.toBeInstanceOf(WrongPasswordError);
    expect(b.db).toEqual(before.db);
    expect(b.disk).toEqual(before.disk);
  });

  it('modified file in the backup: rejected, nothing changed', async () => {
    const b = world();
    const uri = await backupFrom(a, b);
    const open = b.deps.crypto.open;
    b.deps.crypto.open = async (p, u, dir) => {
      await open(p, u, dir);
      b.disk.set(`${dir}/files/tickets/t1.pdf`, 'tampered');
    };
    const before = new Map(b.disk);
    await expect(restoreBackup(b.deps, 'secret123', uri)).rejects.toBeInstanceOf(CorruptBackupError);
    expect(b.db.bookings).toHaveLength(0);
    expect(b.disk).toEqual(before);
  });

  it('error while inserting: copied files are deleted again', async () => {
    const b = world();
    const uri = await backupFrom(a, b);
    b.failInsert();
    const before = new Map(b.disk);
    await expect(restoreBackup(b.deps, 'secret123', uri)).rejects.toThrow('database full');
    expect(b.disk).toEqual(before);
  });
});

describe('matching', () => {
  const existing = (over: Partial<ExistingBooking> = {}): ExistingBooking => ({
    orderNumber: null,
    ticketCode: null,
    journeys: [],
    ...over,
  });

  it('recognises order number or ticket code on their own', () => {
    const p = planRestore(
      [
        bookingOf({ ticketCode: 'NEW' }),
        bookingOf({ orderNumber: 'NEW' }),
        bookingOf({ orderNumber: 'X', ticketCode: 'Y' }),
      ],
      [existing({ orderNumber: '100200300400', ticketCode: 'ABC123' })],
    );
    expect(p.skip).toHaveLength(2);
    expect(p.add.map((b) => b.orderNumber)).toEqual(['X']);
  });

  it('typed in: equal if route, travel date and trains match', () => {
    const manual = bookingOf({ orderNumber: null, ticketCode: null, documents: [] });
    const trip = {
      fromName: 'Köln Hbf',
      toName: 'Münster(Westf)Hbf',
      travelDate: '2026-12-19',
      trains: ['IC 2012'],
    };
    expect(planRestore([manual], [existing({ journeys: [trip] })]).skip).toHaveLength(1);
    expect(
      planRestore([manual], [existing({ journeys: [{ ...trip, trains: ['IC 2013'] }] })]).add,
    ).toHaveLength(1);
    expect(
      planRestore([manual], [existing({ journeys: [{ ...trip, travelDate: '2026-12-20' }] })]).add,
    ).toHaveLength(1);
  });

  it('takes duplicate bookings within the backup only once', () => {
    expect(planRestore([bookingOf(), bookingOf()], []).add).toHaveLength(1);
  });
});

describe('format', () => {
  const minimal = {
    format: 'pluszwanzig-backup',
    version: 1,
    createdAt: 'x',
    settings: {},
    files: [],
    bookings: [],
  };

  it('rejects foreign, newer and malformed data', () => {
    expect(() => parse('not json', fromBase64)).toThrow(BackupFormatError);
    expect(() => parse(JSON.stringify({ ...minimal, format: 'other' }), fromBase64)).toThrow(
      BackupFormatError,
    );
    expect(() => parse(JSON.stringify({ ...minimal, version: 2 }), fromBase64)).toThrow(BackupTooNewError);
    expect(() => parse(JSON.stringify({ ...minimal, bookings: [{}] }), fromBase64)).toThrow(/orderNumber/);
    expect(parse(JSON.stringify(minimal), fromBase64).bookings).toEqual([]);
  });
});

it('backup from a pre-release version: screenshot import becomes a typed-in journey without screenshot', () => {
  const legacy = {
    format: 'pluszwanzig-backup',
    version: 1,
    createdAt: 'x',
    settings: {},
    files: [
      { name: 'files/tickets/t1.png', sha256: 'a' },
      { name: 'files/tickets/t2.pdf', sha256: 'b' },
    ],
    bookings: [
      {
        ...JSON.parse(JSON.stringify(bookingOf({ documents: [], journeys: [] }))),
        importSource: 'screenshot',
        documents: [
          {
            kind: 'screenshot',
            file: 'files/tickets/t1.png',
            sha256: 'a',
            barcodeRaw: null,
            importedAt: 'x',
          },
          {
            kind: 'original-pdf',
            file: 'files/tickets/t2.pdf',
            sha256: 'b',
            barcodeRaw: null,
            importedAt: 'x',
          },
        ],
      },
    ],
  };
  const data = parse(JSON.stringify(legacy), fromBase64);
  expect(data.bookings[0]!.importSource).toBe('manual');
  expect(data.bookings[0]!.documents.map((d) => d.kind)).toEqual(['original-pdf']);
});

it('backup from a pre-release version: leftovers of the online lookup are discarded', () => {
  const journey = JSON.parse(JSON.stringify(journeyOf()));
  const legacy = {
    format: 'pluszwanzig-backup',
    version: 1,
    createdAt: 'x',
    settings: {},
    files: [],
    bookings: [
      {
        ...JSON.parse(JSON.stringify(bookingOf({ documents: [], journeys: [] }))),
        journeys: [
          {
            ...journey,
            bookingLink: 'https://example.invalid/buchung',
            evidence: [
              { ...journey.evidence[1], apiRaw: null },
              { ...journey.evidence[1], kind: 'api', apiRaw: '{"delay":25}' },
            ],
          },
        ],
      },
    ],
  };
  const data = parse(JSON.stringify(legacy), fromBase64);
  const j = data.bookings[0]!.journeys[0]!;
  expect(j.evidence.map((e) => e.kind)).toEqual(['note']);
  expect('bookingLink' in j).toBe(false);
  expect('apiRaw' in j.evidence[0]!).toBe(false);
});

it('backup from a pre-release version: removed settings (notifications, deadlines) are not restored', () => {
  const legacy = {
    format: 'pluszwanzig-backup',
    version: 1,
    createdAt: 'x',
    settings: { reminders: false, usableYears: 2, soonDays: 90, language: 'en' },
    files: [],
    bookings: [],
  };
  expect(parse(JSON.stringify(legacy), fromBase64).settings).toEqual({ language: 'en' });
});
