import type { BackupRepository } from '../../usecases/backup/backup';
import type { BackupBooking } from '../../usecases/backup/format';
import { fileUri, storedPath } from '../files';
import { db } from './client';
import { booking, evidence, journey, leg, setting, ticketDocument } from './schema';

export const backupRepository: BackupRepository = {
  async readAll() {
    // Read documents separately: nested queries build JSON in SQLite, and JSON cannot hold BLOBs
    // (raw barcode bytes).
    const docs = db.select().from(ticketDocument).orderBy(ticketDocument.id).all();
    const rows = await db.query.booking.findMany({
      orderBy: booking.id,
      with: {
        journeys: {
          orderBy: journey.id,
          with: { legs: { orderBy: leg.position }, evidence: { orderBy: evidence.id } },
        },
      },
    });
    return rows.map(({ id, journeys, ...b }): BackupBooking => ({
      ...b,
      documents: docs
        .filter((d) => d.bookingId === id)
        .map(({ id: _d, bookingId: _db, filePath, ...d }) => ({ ...d, file: fileUri(filePath) })),
      journeys: journeys.map(({ id: _j, bookingId: _jb, legs, evidence: ev, ...j }) => ({
        ...j,
        legs: legs.map(({ id: _l, journeyId: _lj, ...l }) => l),
        evidence: ev.map(({ id: _e, journeyId: _ej, filePath, ...e }) => ({
          ...e,
          file: filePath ? fileUri(filePath) : null,
        })),
      })),
    }));
  },

  async readSettings() {
    return Object.fromEntries(
      db
        .select()
        .from(setting)
        .all()
        .map((r) => [r.key, r.value]),
    );
  },

  async existing() {
    const rows = await db.query.booking.findMany({
      columns: { orderNumber: true, ticketCode: true },
      with: {
        journeys: {
          columns: { fromName: true, toName: true, travelDate: true },
          with: { legs: { columns: { category: true, number: true }, orderBy: leg.position } },
        },
      },
    });
    return rows.map((b) => ({
      orderNumber: b.orderNumber,
      ticketCode: b.ticketCode,
      journeys: b.journeys.map((j) => ({
        fromName: j.fromName,
        toName: j.toName,
        travelDate: j.travelDate,
        trains: j.legs.map((l) => `${l.category} ${l.number}`),
      })),
    }));
  },

  async insertAll(bookings, settings) {
    db.transaction((tx) => {
      for (const { documents, journeys, ...b } of bookings) {
        const bookingId = tx.insert(booking).values(b).returning({ id: booking.id }).get().id;
        for (const { file, ...d } of documents) {
          tx.insert(ticketDocument)
            .values({ ...d, bookingId, filePath: storedPath(file) })
            .run();
        }
        for (const { legs, evidence: ev, ...j } of journeys) {
          const journeyId = tx
            .insert(journey)
            .values({ ...j, bookingId })
            .returning({ id: journey.id })
            .get().id;
          for (const l of legs)
            tx.insert(leg)
              .values({ ...l, journeyId })
              .run();
          for (const { file, ...e } of ev)
            tx.insert(evidence)
              .values({ ...e, journeyId, filePath: file ? storedPath(file) : null })
              .run();
        }
      }
      if (settings) {
        for (const [key, value] of Object.entries(settings)) {
          tx.insert(setting)
            .values({ key, value })
            .onConflictDoUpdate({ target: setting.key, set: { value } })
            .run();
        }
      }
    });
  },
};
