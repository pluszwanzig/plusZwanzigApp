import { readFileSync } from 'node:fs';
import { buildStationIndex } from '@pluszwanzig/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { editField, editStation } from './form';
import {
  discardImport,
  readTicketFile,
  saveImport,
  startManual,
  UnsupportedFileError,
  type ImportDeps,
} from './import-ticket';
import type {
  BookingRow,
  DocumentGaps,
  DocumentRow,
  DuplicateHit,
  InitialStatus,
  JourneyRow,
  LegRow,
} from './ports';

const TEXT = readFileSync(
  new URL('../../../packages/ticket-parser/test/fixtures/online-ticket.raw.txt', import.meta.url),
  'utf8',
);
const STATIONS = buildStationIndex([
  [8000207, 'Köln Hbf'],
  [8000263, 'Münster(Westf)Hbf'],
]);

interface Fake {
  deps: ImportDeps;
  files: Set<string>;
  deleted: string[];
  inserted: {
    booking: BookingRow;
    journey: JourneyRow;
    legs: LegRow[];
    doc: DocumentRow | null;
    initial: InitialStatus;
  }[];
  attached: { bookingId: number; doc: DocumentRow; gaps: DocumentGaps }[];
  setDuplicate(d: DuplicateHit | null): void;
  setText(t: string): void;
  failInsert(): void;
  setNow(now: string): void;
}

function fake(): Fake {
  const files = new Set<string>(['cache://share/ticket.pdf']);
  const deleted: string[] = [];
  const inserted: Fake['inserted'] = [];
  const attached: Fake['attached'] = [];
  let duplicate: DuplicateHit | null = null;
  let text = TEXT;
  let insertFails = false;
  let now = '2027-02-21T10:00';
  let n = 0;
  const deps: ImportDeps = {
    pdf: {
      extractText: async () => text,
      renderPage: async () => {
        const uri = `cache://page-${++n}.png`;
        files.add(uri);
        return uri;
      },
    },
    barcode: { readAztec: async () => null },
    files: {
      copyToTickets: async (src, ext) => {
        if (!files.has(src)) throw new Error(`missing: ${src}`);
        const uri = `docs://tickets/${++n}.${ext}`;
        files.add(uri);
        return uri;
      },
      delete: (uri) => {
        files.delete(uri);
        deleted.push(uri);
      },
      sha256: async (uri) => (files.has(uri) ? 'abc123' : 'missing'),
    },
    repo: {
      findDuplicate: async () => duplicate,
      insertImport: async (booking, journey, legs, doc, initial) => {
        if (insertFails) throw new Error('DB full');
        inserted.push({ booking, journey, legs, doc, initial });
        return { journeyId: 42 };
      },
      attachDocument: async (bookingId, doc, gaps) => {
        attached.push({ bookingId, doc, gaps });
      },
    },
    clock: { nowBerlin: () => now },
    stations: { index: () => STATIONS },
  };
  return {
    deps,
    files,
    deleted,
    inserted,
    attached,
    setDuplicate: (d) => (duplicate = d),
    setText: (t) => (text = t),
    failInsert: () => (insertFails = true),
    setNow: (n) => (now = n),
  };
}

const incoming = {
  uri: 'cache://share/ticket.pdf',
  mimeType: 'application/pdf',
  source: 'pdf-share' as const,
};
let f: Fake;
beforeEach(() => {
  f = fake();
});

describe('readTicketFile', () => {
  it('reads the ticket, matches stations and deletes the rendered image', async () => {
    const p = await readTicketFile(f.deps, incoming);
    expect(p.review.layoutKnown).toBe(true);
    expect(p.review.form.from).toBe('Köln Hbf');
    expect(p.review.form.fromEva).toBe(8000207);
    expect(p.review.stations.to.kind).toBe('exact');
    expect(p.review.form.sources.orderNumber).toBe('pdf-text');
    expect(p.review.warnings).toEqual(['No barcode found']);
    expect([...f.files].filter((u) => u.endsWith('.png'))).toEqual([]);
    expect(p.duplicate).toBeNull();
  });

  it('also deletes the rendered image when reading the barcode fails', async () => {
    f.deps.barcode.readAztec = async () => {
      throw new Error('broken');
    };
    await expect(readTicketFile(f.deps, incoming)).rejects.toThrow('broken');
    expect([...f.files].filter((u) => u.endsWith('.png'))).toEqual([]);
  });

  it('unknown layout: the form opens instead of aborting', async () => {
    f.setText('Rechnung Nr. 4711');
    const p = await readTicketFile(f.deps, incoming);
    expect(p.review.layoutKnown).toBe(false);
    expect(p.review.form.from).toBe('');
  });

  it('rejects everything except PDF, including images', async () => {
    await expect(readTicketFile(f.deps, { ...incoming, mimeType: 'image/png' })).rejects.toBeInstanceOf(
      UnsupportedFileError,
    );
    await expect(readTicketFile(f.deps, { ...incoming, mimeType: 'text/plain' })).rejects.toBeInstanceOf(
      UnsupportedFileError,
    );
  });
});

describe('saveImport', () => {
  it('copies, verifies the checksum of the copy, saves and clears the cache', async () => {
    const p = await readTicketFile(f.deps, incoming);
    const r = await saveImport(f.deps, p, p.review.form);
    expect(r).toEqual({ kind: 'created', journeyId: 42 });
    const row = f.inserted[0]!;
    expect(row.doc).toMatchObject({ kind: 'original-pdf', sha256: 'abc123' });
    expect(row.doc?.filePath).toMatch(/^docs:\/\/tickets\//);
    expect(row.journey.printedValidUntil).toBe('2027-03-04T10:00:00+01:00');
    expect(row.journey.fromEva).toBe(8000207);
    expect(row.legs[0]).toMatchObject({ departureEva: 8000207, arrivalEva: 8000263, trainBound: true });
    expect(row.booking.createdAt).toBe('2027-02-21T10:00:00+01:00');
    expect(f.files.has(incoming.uri)).toBe(false);
  });

  it('stores corrections as "manual"', async () => {
    const p = await readTicketFile(f.deps, incoming);
    const form = editField(p.review.form, 'offer', 'Flexpreis');
    await saveImport(f.deps, p, form);
    expect(f.inserted[0]!.journey).toMatchObject({
      offer: 'Flexpreis',
      sources: expect.objectContaining({ offer: 'manual' }),
    });
    expect(f.inserted[0]!.booking.sources.orderNumber).toBe('pdf-text');
  });

  it('re-matches a changed station on save', async () => {
    const p = await readTicketFile(f.deps, incoming);
    await saveImport(f.deps, p, editStation(p.review.form, 'from', 'Münster (Westf) Hbf'));
    expect(f.inserted[0]!.journey).toMatchObject({ fromName: 'Münster (Westf) Hbf', fromEva: 8000263 });
    expect(f.inserted[0]!.journey.sources.from).toBe('manual');
  });

  it('duplicate with PDF: create nothing, clear cache, point to the existing journey', async () => {
    const p = await readTicketFile(f.deps, incoming);
    f.setDuplicate({ bookingId: 7, journeyId: 9, hasPdf: true });
    expect(await saveImport(f.deps, p, p.review.form)).toEqual({ kind: 'duplicate', journeyId: 9 });
    expect(f.inserted).toEqual([]);
    expect([...f.files].filter((u) => u.startsWith('docs://'))).toEqual([]);
    expect(f.files.has(incoming.uri)).toBe(false);
  });

  it('duplicate without PDF: the PDF is attached', async () => {
    const p = await readTicketFile(f.deps, incoming);
    f.setDuplicate({ bookingId: 7, journeyId: 9, hasPdf: false });
    expect(await saveImport(f.deps, p, p.review.form)).toEqual({ kind: 'attached', journeyId: 9 });
    expect(f.attached[0]?.bookingId).toBe(7);
    expect(f.attached[0]?.doc.importedAt).toBe('2027-02-21T10:00:00+01:00');
    expect(f.attached[0]?.gaps.delayRuleQuote).toMatch(/^Bei einer zu erwartenden Verspätung ab 20 Minuten/);
    expect(f.attached[0]?.gaps.legs).toEqual([
      {
        category: 'IC',
        number: '2012',
        arrivalName: 'Münster(Westf)Hbf',
        arrivalPlanned: '2027-03-03T09:52:00+01:00',
        arrivalPlatform: '11',
        departurePlatform: '4',
      },
    ]);
    expect(f.inserted).toEqual([]);
  });

  it('removes the copy when saving fails and keeps the cache for another attempt', async () => {
    const p = await readTicketFile(f.deps, incoming);
    f.failInsert();
    await expect(saveImport(f.deps, p, p.review.form)).rejects.toThrow('DB full');
    expect([...f.files].filter((u) => u.startsWith('docs://'))).toEqual([]);
    expect(f.files.has(incoming.uri)).toBe(true);
  });

  it('aborts when the checksum of the copy differs', async () => {
    const p = await readTicketFile(f.deps, incoming);
    await expect(saveImport(f.deps, { ...p, sha256: 'different' }, p.review.form)).rejects.toThrow(
      'Checksum',
    );
    expect([...f.files].filter((u) => u.startsWith('docs://'))).toEqual([]);
  });

  it('refuses to save without required fields, before any file is copied', async () => {
    const p = await readTicketFile(f.deps, incoming);
    await expect(saveImport(f.deps, p, editField(p.review.form, 'from', ' '))).rejects.toThrow(
      'Required fields',
    );
    expect([...f.files].filter((u) => u.startsWith('docs://'))).toEqual([]);
  });
});

// The test ticket: IC 2012 on 03.03.2027, printed validity 03.03. 00:00 to 04.03. 10:00.
describe('saveImport: train binding lifted?', () => {
  it('a later journey is saved "just in case" without asking', async () => {
    const p = await readTicketFile(f.deps, incoming);
    expect(await saveImport(f.deps, p, p.review.form)).toEqual({ kind: 'created', journeyId: 42 });
    expect(f.inserted[0]!.initial).toEqual({
      status: 'planned',
      releaseReason: null,
      releaseDate: null,
      evidence: null,
    });
  });

  it('from the day of travel on, an answer is required; nothing is saved and the cache copy stays', async () => {
    f.setNow('2027-03-03T18:00');
    const p = await readTicketFile(f.deps, incoming);
    expect(await saveImport(f.deps, p, p.review.form)).toEqual({ kind: 'invalid-release', code: 'missing' });
    expect(f.inserted).toEqual([]);
    expect(f.files.has(incoming.uri)).toBe(true);
  });

  it('"yes" saves the journey as released, with the delay as first evidence', async () => {
    f.setNow('2027-03-03T18:00');
    const p = await readTicketFile(f.deps, incoming);
    const r = await saveImport(f.deps, p, p.review.form, {
      lifted: true,
      reason: 'delay20',
      date: '2027-03-03',
      delayMinutes: 47,
    });
    expect(r).toEqual({ kind: 'created', journeyId: 42 });
    expect(f.inserted[0]!.initial).toEqual({
      status: 'released',
      releaseReason: 'delay20',
      releaseDate: '2027-03-03',
      evidence: { delayMinutes: 47, cancelled: false },
    });
  });

  it('"cancelled" is stored as cancellation evidence even without minutes', async () => {
    f.setNow('2027-03-10T09:00');
    const p = await readTicketFile(f.deps, incoming);
    await saveImport(f.deps, p, p.review.form, {
      lifted: true,
      reason: 'cancelled',
      date: '2027-03-03',
      delayMinutes: null,
    });
    expect(f.inserted[0]!.initial.evidence).toEqual({ delayMinutes: null, cancelled: true });
  });

  it('"yes" without a delay stores no evidence', async () => {
    f.setNow('2027-03-03T18:00');
    const p = await readTicketFile(f.deps, incoming);
    await saveImport(f.deps, p, p.review.form, {
      lifted: true,
      reason: 'missedConnection',
      date: '2027-03-03',
      delayMinutes: null,
    });
    expect(f.inserted[0]!.initial).toMatchObject({ status: 'released', evidence: null });
  });

  it('rejects a release date outside the printed validity or in the future, like the detail screen', async () => {
    f.setNow('2027-03-10T09:00');
    const p = await readTicketFile(f.deps, incoming);
    const answer = (date: string) => ({ lifted: true, reason: 'delay20', date, delayMinutes: null }) as const;
    expect(await saveImport(f.deps, p, p.review.form, answer('2027-03-05'))).toEqual({
      kind: 'invalid-release',
      code: 'date-outside-validity',
    });
    f.setNow('2027-03-03T06:00');
    expect(await saveImport(f.deps, p, p.review.form, answer('2027-03-04'))).toEqual({
      kind: 'invalid-release',
      code: 'date-in-future',
    });
    expect(f.inserted).toEqual([]);
  });

  it('rejects an impossible delay', async () => {
    f.setNow('2027-03-03T18:00');
    const p = await readTicketFile(f.deps, incoming);
    const r = await saveImport(f.deps, p, p.review.form, {
      lifted: true,
      reason: 'delay20',
      date: '2027-03-03',
      delayMinutes: -5,
    });
    expect(r).toEqual({ kind: 'invalid-release', code: 'delay' });
  });

  it('"no" saves the journey as planned, also for a past day of travel', async () => {
    f.setNow('2027-03-10T09:00');
    const p = await readTicketFile(f.deps, incoming);
    expect(await saveImport(f.deps, p, p.review.form, { lifted: false })).toEqual({
      kind: 'created',
      journeyId: 42,
    });
    expect(f.inserted[0]!.initial.status).toBe('planned');
  });

  it('counter-check: attaching a PDF to an existing journey needs no answer and keeps its status', async () => {
    f.setNow('2027-03-10T09:00');
    const p = await readTicketFile(f.deps, incoming);
    f.setDuplicate({ bookingId: 7, journeyId: 9, hasPdf: false });
    expect(await saveImport(f.deps, p, p.review.form)).toEqual({ kind: 'attached', journeyId: 9 });
    expect(f.inserted).toEqual([]);
  });
});

it('cancelling deletes the cache copy', async () => {
  const p = await readTicketFile(f.deps, incoming);
  discardImport(f.deps, p);
  expect(f.files.has(incoming.uri)).toBe(false);
});

describe('typing it in', () => {
  it('starts with an empty form without a file', () => {
    const p = startManual(f.deps);
    expect(p.file).toBeNull();
    expect(p.review.form.from).toBe('');
    expect(p.review.form.legs).toEqual([]);
  });

  it('saves without a document and copies nothing', async () => {
    const p = startManual(f.deps);
    const filled = (await readTicketFile(f.deps, incoming)).review.form;
    expect(await saveImport(f.deps, p, filled)).toEqual({ kind: 'created', journeyId: 42 });
    expect(f.inserted[0]!.doc).toBeNull();
    expect(f.inserted[0]!.booking.importSource).toBe('manual');
    expect([...f.files].filter((u) => u.startsWith('docs://'))).toEqual([]);
  });

  it('counter-check: a known order number creates no duplicate', async () => {
    const filled = (await readTicketFile(f.deps, incoming)).review.form;
    f.setDuplicate({ bookingId: 7, journeyId: 9, hasPdf: false });
    expect(await saveImport(f.deps, startManual(f.deps), filled)).toEqual({
      kind: 'duplicate',
      journeyId: 9,
    });
    expect(f.inserted).toEqual([]);
  });

  it('cancelling without a file deletes nothing', () => {
    discardImport(f.deps, startManual(f.deps));
    expect(f.deleted).toEqual([]);
  });
});
