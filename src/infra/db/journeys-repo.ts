import { berlinToIso, type LocalDateTime } from '@pluszwanzig/domain';
import { and, count, eq, ne } from 'drizzle-orm';
import type { EvidenceRow } from '../../usecases/evidence/add-evidence';
import type { DeletionRepository } from '../../usecases/journeys/delete';
import type { JourneyRepository } from '../../usecases/journeys/ports';
import { fileUri, storedPath } from '../files';
import { db } from './client';
import { booking, evidence, journey, leg, ticketDocument } from './schema';

export const journeyRepository: JourneyRepository = {
  async load(id) {
    const r = await db.query.journey.findFirst({
      where: eq(journey.id, id),
      with: {
        legs: {
          columns: {
            position: true,
            category: true,
            number: true,
            departurePlanned: true,
            arrivalPlanned: true,
          },
        },
      },
    });
    return r ?? null;
  },
  async saveState(id, s) {
    db.update(journey)
      .set({
        status: s.status,
        releaseReason: s.release?.reason ?? null,
        releaseDate: s.release?.date ?? null,
        releaseAutomatic: s.release?.automatic ?? null,
        redeemedAt: s.redeemed?.date ?? null,
        redeemedPrevious: s.redeemed?.previous ?? null,
      })
      .where(eq(journey.id, id))
      .run();
  },
};

export function markOpened(id: number, now: LocalDateTime): void {
  db.update(journey)
    .set({ lastOpenedAt: berlinToIso(now) })
    .where(eq(journey.id, id))
    .run();
}

export const evidenceRepository = {
  async insertEvidence(row: EvidenceRow) {
    db.insert(evidence)
      .values({ ...row, filePath: row.filePath ? storedPath(row.filePath) : null })
      .run();
  },
};

const uris = (rows: { filePath: string | null }[]): string[] =>
  rows.flatMap((r) => (r.filePath ? [fileUri(r.filePath)] : []));

/**
 * Deletion. Children are deleted explicitly, not just via foreign keys: live queries are not
 * informed about cascaded deletes.
 */
export const deletionRepository: DeletionRepository = {
  async journeyFiles(journeyId) {
    const j = db
      .select({ bookingId: journey.bookingId })
      .from(journey)
      .where(eq(journey.id, journeyId))
      .get();
    if (!j) return null;
    const siblings = db
      .select({ n: count() })
      .from(journey)
      .where(and(eq(journey.bookingId, j.bookingId), ne(journey.id, journeyId)))
      .get();
    const lastOfBooking = (siblings?.n ?? 0) === 0;
    const ev = db
      .select({ filePath: evidence.filePath })
      .from(evidence)
      .where(eq(evidence.journeyId, journeyId))
      .all();
    const docs = lastOfBooking
      ? db
          .select({ filePath: ticketDocument.filePath })
          .from(ticketDocument)
          .where(eq(ticketDocument.bookingId, j.bookingId))
          .all()
      : [];
    return { lastOfBooking, files: [...uris(ev), ...uris(docs)] };
  },

  async deleteJourney(journeyId, withBooking) {
    db.transaction((tx) => {
      const j = tx
        .select({ bookingId: journey.bookingId })
        .from(journey)
        .where(eq(journey.id, journeyId))
        .get();
      if (!j) return;
      tx.delete(evidence).where(eq(evidence.journeyId, journeyId)).run();
      tx.delete(leg).where(eq(leg.journeyId, journeyId)).run();
      tx.delete(journey).where(eq(journey.id, journeyId)).run();
      if (withBooking) {
        tx.delete(ticketDocument).where(eq(ticketDocument.bookingId, j.bookingId)).run();
        tx.delete(booking).where(eq(booking.id, j.bookingId)).run();
      }
    });
  },

  async evidenceFile(evidenceId) {
    const e = db
      .select({ filePath: evidence.filePath })
      .from(evidence)
      .where(eq(evidence.id, evidenceId))
      .get();
    return e ? { file: e.filePath ? fileUri(e.filePath) : null } : null;
  },

  async deleteEvidence(evidenceId) {
    db.delete(evidence).where(eq(evidence.id, evidenceId)).run();
  },

  async allFiles() {
    return [
      ...uris(db.select({ filePath: evidence.filePath }).from(evidence).all()),
      ...uris(db.select({ filePath: ticketDocument.filePath }).from(ticketDocument).all()),
    ];
  },

  async deleteAll() {
    db.transaction((tx) => {
      tx.delete(evidence).run();
      tx.delete(leg).run();
      tx.delete(journey).run();
      tx.delete(ticketDocument).run();
      tx.delete(booking).run();
    });
  },
};
