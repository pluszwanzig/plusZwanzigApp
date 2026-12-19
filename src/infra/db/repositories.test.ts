/**
 * Repository tests against real SQLite (node:sqlite) with the app's migrations.
 * Covers what only showed up on the emulator so far: BLOBs in backups, gap filling, deletion.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookingRow, DocumentRow, InitialStatus, JourneyRow, LegRow } from '../../usecases/import/ports';
import { createTestDb } from './testing/node-sqlite';

const ctx = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock('./client', () => ({
  get db() {
    return ctx.current;
  },
}));
// File addresses: the app stores paths below its documents folder; here a fixed fake root.
vi.mock('../files', () => ({
  storedPath: (uri: string) => uri.replace('file:///docs/', ''),
  fileUri: (stored: string) => `file:///docs/${stored}`,
}));

const { ticketRepository } = await import('./tickets-repo');
const { backupRepository } = await import('./backup-repo');
const { deletionRepository, evidenceRepository } = await import('./journeys-repo');

let sqlite: ReturnType<typeof createTestDb>['sqlite'];
beforeEach(() => {
  const t = createTestDb();
  ctx.current = t.db;
  sqlite = t.sqlite;
});

const count = (table: string) =>
  (sqlite.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n;

const booking = (over: Partial<BookingRow> = {}): BookingRow => ({
  orderNumber: '100200300400',
  ticketCode: 'QX7T2KLM',
  bookedAt: null,
  totalPriceCents: 4590,
  travelerName: null,
  importSource: 'pdf-share',
  sources: {},
  createdAt: '2026-12-01T10:00:00+01:00',
  ...over,
});

const journey = (over: Partial<JourneyRow> = {}): JourneyRow => ({
  fromName: 'Köln Hbf',
  fromEva: 8000207,
  toName: 'Münster(Westf)Hbf',
  toEva: 8000263,
  via: null,
  offer: 'Sparpreis',
  travelClass: 1,
  discount: null,
  printedValidFrom: '2027-01-11T00:00:00+01:00',
  printedValidUntil: '2027-01-12T10:00:00+01:00',
  travelDate: '2027-01-11',
  delayRuleQuote: null,
  sources: {},
  createdAt: '2026-12-01T10:00:00+01:00',
  ...over,
});

const leg = (over: Partial<LegRow> = {}): LegRow => ({
  position: 0,
  category: 'IC',
  number: '2012',
  departureName: 'Köln Hbf',
  departureEva: 8000207,
  departurePlanned: '2027-01-11T08:05:00+01:00',
  departurePlatform: null,
  arrivalName: null,
  arrivalEva: null,
  arrivalPlanned: null,
  arrivalPlatform: null,
  trainBound: true,
  coach: '9',
  seat: '55',
  reservationNumber: null,
  sources: {},
  ...over,
});

const PLANNED: InitialStatus = { status: 'planned', releaseReason: null, releaseDate: null, evidence: null };

const pdf = (name = 'a.pdf', barcode: Uint8Array | null = new Uint8Array([0, 1, 254, 255])): DocumentRow => ({
  kind: 'original-pdf',
  filePath: `file:///docs/tickets/${name}`,
  sha256: `sha-${name}`,
  barcodeRaw: barcode,
  importedAt: '2026-12-01T10:00:00+01:00',
});

describe('migrations', () => {
  it('create the current schema without leftovers', () => {
    const tables = (
      sqlite.prepare("select name from sqlite_master where type='table'").all() as { name: string }[]
    )
      .map((t) => t.name)
      .filter((n) => !n.startsWith('sqlite_') && !n.startsWith('__'))
      .sort();
    expect(tables).toEqual(['booking', 'evidence', 'journey', 'leg', 'setting', 'ticket_document']);
  });
});

describe('ticketRepository', () => {
  it('stores a journey whose train binding was already lifted, with the delay as first evidence', async () => {
    const { journeyId } = await ticketRepository.insertImport(booking(), journey(), [leg()], null, {
      status: 'released',
      releaseReason: 'delay20',
      releaseDate: '2027-01-11',
      evidence: { delayMinutes: 47, cancelled: false },
    });
    expect(
      sqlite
        .prepare('select status, release_reason, release_date, release_automatic from journey where id = ?')
        .get(journeyId),
    ).toEqual({
      status: 'released',
      release_reason: 'delay20',
      release_date: '2027-01-11',
      release_automatic: 0,
    });
    expect(
      sqlite
        .prepare('select kind, file_path, text, recorded_at, delay_minutes, cancelled from evidence')
        .all(),
    ).toEqual([
      {
        kind: 'note',
        file_path: null,
        text: null,
        recorded_at: '2026-12-01T10:00:00+01:00',
        delay_minutes: 47,
        cancelled: 0,
      },
    ]);
  });

  it('stores paths relative to the documents folder and finds duplicates by order or checksum', async () => {
    const { journeyId } = await ticketRepository.insertImport(booking(), journey(), [leg()], pdf(), PLANNED);
    expect(journeyId).toBeGreaterThan(0);
    expect(sqlite.prepare('select file_path from ticket_document').get()).toEqual({
      file_path: 'tickets/a.pdf',
    });

    expect(
      await ticketRepository.findDuplicate({
        orderNumber: '100200300400',
        ticketCode: 'QX7T2KLM',
        sha256: null,
      }),
    ).toMatchObject({ journeyId, hasPdf: true });
    expect(
      await ticketRepository.findDuplicate({ orderNumber: null, ticketCode: null, sha256: 'sha-a.pdf' }),
    ).toMatchObject({
      journeyId,
    });
    expect(
      await ticketRepository.findDuplicate({ orderNumber: 'x', ticketCode: 'y', sha256: 'nope' }),
    ).toBeNull();
  });

  it('attaching a PDF only fills gaps and never overwrites', async () => {
    const { journeyId } = await ticketRepository.insertImport(
      booking({ importSource: 'manual' }),
      journey(),
      [leg({ departurePlatform: '5' })],
      null,
      PLANNED,
    );
    const dup = await ticketRepository.findDuplicate({
      orderNumber: '100200300400',
      ticketCode: 'QX7T2KLM',
      sha256: null,
    });
    expect(dup).toMatchObject({ journeyId, hasPdf: false });

    await ticketRepository.attachDocument(dup!.bookingId, pdf(), {
      delayRuleQuote: 'Bei einer zu erwartenden Verspätung …',
      legs: [
        {
          category: 'IC',
          number: '2012',
          arrivalName: 'Münster(Westf)Hbf',
          arrivalPlanned: '2027-01-11T10:00:00+01:00',
          arrivalPlatform: '2',
          departurePlatform: '7', // must not overwrite "5"
        },
      ],
    });
    expect(
      sqlite.prepare('select departure_platform, arrival_platform, arrival_name, coach from leg').get(),
    ).toEqual({
      departure_platform: '5',
      arrival_platform: '2',
      arrival_name: 'Münster(Westf)Hbf',
      coach: '9',
    });
    expect(sqlite.prepare('select delay_rule_quote as q from journey').get()).toEqual({
      q: 'Bei einer zu erwartenden Verspätung …',
    });
    expect(count('ticket_document')).toBe(1);
  });
});

describe('backupRepository', () => {
  it('reads barcode bytes (BLOB) and file addresses; writes them back unchanged', async () => {
    const barcode = Uint8Array.from({ length: 300 }, (_, i) => (i * 7) % 256);
    await ticketRepository.insertImport(booking(), journey(), [leg()], pdf('a.pdf', barcode), PLANNED);
    const all = await backupRepository.readAll();
    expect(all).toHaveLength(1);
    expect(all[0]!.documents[0]!.file).toBe('file:///docs/tickets/a.pdf');
    expect(new Uint8Array(all[0]!.documents[0]!.barcodeRaw!)).toEqual(barcode);

    // Into a second, empty database
    const second = createTestDb();
    ctx.current = second.db;
    await backupRepository.insertAll(all, { language: 'en' });
    const again = await backupRepository.readAll();
    expect(again).toEqual(all);
    expect(await backupRepository.readSettings()).toEqual({ language: 'en' });
    expect(await backupRepository.existing()).toEqual([
      {
        orderNumber: '100200300400',
        ticketCode: 'QX7T2KLM',
        journeys: [
          {
            fromName: 'Köln Hbf',
            toName: 'Münster(Westf)Hbf',
            travelDate: '2027-01-11',
            trains: ['IC 2012'],
          },
        ],
      },
    ]);
  });

  it('a failing insert leaves nothing behind (transaction)', async () => {
    const all = [
      {
        ...booking(),
        documents: [],
        journeys: [
          {
            ...journey(),
            status: 'planned' as const,
            releaseReason: null,
            releaseDate: null,
            releaseAutomatic: null,
            redeemedAt: null,
            redeemedPrevious: null,
            lastOpenedAt: null,
            // two legs at the same position violate the unique index
            legs: [leg(), leg()],
            evidence: [],
          },
        ],
      },
    ];
    await expect(backupRepository.insertAll(all, null)).rejects.toThrow();
    expect(count('booking')).toBe(0);
    expect(count('journey')).toBe(0);
  });
});

describe('deletionRepository', () => {
  async function outAndBack() {
    const id = (await ticketRepository.insertImport(booking(), journey(), [leg()], pdf(), PLANNED)).journeyId;
    const bookingId = (sqlite.prepare('select booking_id as b from journey').get() as { b: number }).b;
    const back = (
      sqlite
        .prepare(
          `insert into journey (booking_id, from_name, to_name, printed_valid_from, printed_valid_until, travel_date, created_at)
           values (?, 'Münster(Westf)Hbf', 'Köln Hbf', '2027-01-13', '2027-01-14', '2027-01-13', 'x') returning id`,
        )
        .get(bookingId) as { id: number }
    ).id;
    await evidenceRepository.insertEvidence({
      journeyId: id,
      kind: 'photo',
      filePath: 'file:///docs/evidence/photo.jpg',
      text: null,
      recordedAt: 'x',
      delayMinutes: 25,
      cancelled: false,
    });
    return { id, back };
  }

  it('outbound of a round trip: booking and PDF stay for the return journey', async () => {
    const { id, back } = await outAndBack();
    expect(await deletionRepository.journeyFiles(id)).toEqual({
      lastOfBooking: false,
      files: ['file:///docs/evidence/photo.jpg'],
    });
    await deletionRepository.deleteJourney(id, false);
    expect(count('journey')).toBe(1);
    expect(count('evidence')).toBe(0);
    expect(count('ticket_document')).toBe(1);

    expect(await deletionRepository.journeyFiles(back)).toEqual({
      lastOfBooking: true,
      files: ['file:///docs/tickets/a.pdf'],
    });
    await deletionRepository.deleteJourney(back, true);
    expect([count('booking'), count('journey'), count('leg'), count('ticket_document')]).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it('delete everything keeps settings', async () => {
    await outAndBack();
    sqlite.prepare(`insert into setting (key, value) values ('language', '"en"')`).run();
    expect((await deletionRepository.allFiles()).sort()).toEqual([
      'file:///docs/evidence/photo.jpg',
      'file:///docs/tickets/a.pdf',
    ]);
    await deletionRepository.deleteAll();
    expect([count('booking'), count('journey'), count('evidence'), count('ticket_document')]).toEqual([
      0, 0, 0, 0,
    ]);
    expect(count('setting')).toBe(1);
  });
});
