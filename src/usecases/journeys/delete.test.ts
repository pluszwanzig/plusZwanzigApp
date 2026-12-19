import { describe, expect, it } from 'vitest';
import {
  cleanOrphanFiles,
  deleteEverything,
  deleteEvidence,
  deleteJourney,
  type DeletionDeps,
} from './delete';

interface Booking {
  id: number;
  docs: string[];
  journeys: { id: number; evidence: { id: number; file: string | null }[] }[];
}

function world(bookings: Booking[]) {
  const disk = new Set(
    bookings.flatMap((b) => [
      ...b.docs,
      ...b.journeys.flatMap((j) => j.evidence.flatMap((e) => e.file ?? [])),
    ]),
  );
  const log: string[] = [];
  let failDb = false;
  const find = (journeyId: number) => bookings.find((b) => b.journeys.some((j) => j.id === journeyId));
  const deps: DeletionDeps = {
    repo: {
      journeyFiles: async (id) => {
        const b = find(id);
        if (!b) return null;
        const j = b.journeys.find((x) => x.id === id)!;
        const last = b.journeys.length === 1;
        return {
          lastOfBooking: last,
          files: [...j.evidence.flatMap((e) => e.file ?? []), ...(last ? b.docs : [])],
        };
      },
      deleteJourney: async (id, withBooking) => {
        if (failDb) throw new Error('database locked');
        log.push(`db:journey ${id}${withBooking ? ' +booking' : ''}`);
        const b = find(id)!;
        b.journeys = b.journeys.filter((j) => j.id !== id);
        if (withBooking) bookings.splice(bookings.indexOf(b), 1);
      },
      evidenceFile: async (id) => {
        const e = bookings.flatMap((b) => b.journeys.flatMap((j) => j.evidence)).find((x) => x.id === id);
        return e ? { file: e.file } : null;
      },
      deleteEvidence: async (id) => {
        log.push(`db:evidence ${id}`);
        for (const b of bookings)
          for (const j of b.journeys) j.evidence = j.evidence.filter((e) => e.id !== id);
      },
      allFiles: async () => [...disk],
      deleteAll: async () => {
        log.push('db:all');
        bookings.length = 0;
      },
    },
    files: {
      delete: (uri) => {
        log.push(`file:${uri}`);
        disk.delete(uri);
      },
    },
  };
  return { deps, disk, log, bookings, failDb: () => (failDb = true) };
}

const single = (): Booking[] => [
  {
    id: 1,
    docs: ['t/a.pdf', 't/a.png'],
    journeys: [
      {
        id: 10,
        evidence: [
          { id: 100, file: 'e/photo.jpg' },
          { id: 101, file: null },
        ],
      },
    ],
  },
  { id: 2, docs: ['t/b.pdf'], journeys: [{ id: 20, evidence: [] }] },
];

describe('deleting a journey', () => {
  it("booking's last journey: booking, documents and evidence go with it; other bookings stay", async () => {
    const w = world(single());
    expect(await deleteJourney(w.deps, 10)).toBe(true);
    expect(w.bookings.map((b) => b.id)).toEqual([2]);
    expect([...w.disk]).toEqual(['t/b.pdf']);
    // database first, then the files
    expect(w.log[0]).toBe('db:journey 10 +booking');
  });

  it('outbound and return: the booking and its PDF stay for the other journey', async () => {
    const w = world([
      {
        id: 1,
        docs: ['t/a.pdf'],
        journeys: [
          { id: 10, evidence: [{ id: 100, file: 'e/x.jpg' }] },
          { id: 11, evidence: [] },
        ],
      },
    ]);
    await deleteJourney(w.deps, 10);
    expect(w.bookings[0]!.journeys.map((j) => j.id)).toEqual([11]);
    expect([...w.disk]).toEqual(['t/a.pdf']);
  });

  it('unknown journey: nothing happens', async () => {
    const w = world(single());
    expect(await deleteJourney(w.deps, 999)).toBe(false);
    expect(w.log).toEqual([]);
  });

  it('database error: no file is deleted', async () => {
    const w = world(single());
    w.failDb();
    await expect(deleteJourney(w.deps, 10)).rejects.toThrow('database locked');
    expect(w.disk.size).toBe(4);
  });
});

describe('removing evidence', () => {
  it('deletes record and file, leaves the rest', async () => {
    const w = world(single());
    expect(await deleteEvidence(w.deps, 100)).toBe(true);
    expect(w.disk.has('e/photo.jpg')).toBe(false);
    expect(w.disk.size).toBe(3);
    expect(w.bookings[0]!.journeys[0]!.evidence.map((e) => e.id)).toEqual([101]);
  });

  it('note without file and unknown evidence', async () => {
    const w = world(single());
    expect(await deleteEvidence(w.deps, 101)).toBe(true);
    expect(await deleteEvidence(w.deps, 999)).toBe(false);
    expect(w.disk.size).toBe(4);
  });
});

it('delete everything: no booking, no file remains', async () => {
  const w = world(single());
  await deleteEverything(w.deps);
  expect(w.bookings).toEqual([]);
  expect(w.disk.size).toBe(0);
  expect(w.log[0]).toBe('db:all');
});

describe('cleanup on startup', () => {
  it('deletes only files without a record', async () => {
    const w = world(single());
    w.disk.add('t/orphan.png');
    w.disk.add('e/orphan.jpg');
    const all = () => [...w.disk];
    const referenced = single().flatMap((b) => [
      ...b.docs,
      ...b.journeys.flatMap((j) => j.evidence.flatMap((e) => e.file ?? [])),
    ]);
    w.deps.repo.allFiles = async () => referenced;
    expect(await cleanOrphanFiles({ ...w.deps, files: { ...w.deps.files, list: all } })).toBe(2);
    expect([...w.disk].sort()).toEqual([...referenced].sort());
  });

  it('counter-check: if reading the database fails, nothing is deleted', async () => {
    const w = world(single());
    w.deps.repo.allFiles = async () => {
      throw new Error('database locked');
    };
    const before = w.disk.size;
    await expect(
      cleanOrphanFiles({ ...w.deps, files: { ...w.deps.files, list: () => [...w.disk] } }),
    ).rejects.toThrow();
    expect(w.disk.size).toBe(before);
  });
});
