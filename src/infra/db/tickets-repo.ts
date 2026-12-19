import { and, eq, isNull } from 'drizzle-orm';
import type { DocumentRow, TicketRepository } from '../../usecases/import/ports';
import { storedPath } from '../files';
import { db } from './client';
import { booking, evidence, journey, leg, ticketDocument } from './schema';

function hasPdf(bookingId: number): boolean {
  return !!db
    .select({ id: ticketDocument.id })
    .from(ticketDocument)
    .where(and(eq(ticketDocument.bookingId, bookingId), eq(ticketDocument.kind, 'original-pdf')))
    .get();
}

function firstJourney(bookingId: number): number | undefined {
  return db
    .select({ id: journey.id })
    .from(journey)
    .where(eq(journey.bookingId, bookingId))
    .orderBy(journey.id)
    .get()?.id;
}

const docValues = (bookingId: number, doc: DocumentRow) => ({
  bookingId,
  kind: doc.kind,
  filePath: storedPath(doc.filePath),
  sha256: doc.sha256,
  barcodeRaw: doc.barcodeRaw,
  importedAt: doc.importedAt,
});

export const ticketRepository: TicketRepository = {
  async findDuplicate({ orderNumber, ticketCode, sha256 }) {
    let bookingId: number | undefined;
    if (orderNumber && ticketCode) {
      bookingId = db
        .select({ id: booking.id })
        .from(booking)
        .where(and(eq(booking.orderNumber, orderNumber), eq(booking.ticketCode, ticketCode)))
        .get()?.id;
    }
    if (sha256) {
      bookingId ??= db
        .select({ id: ticketDocument.bookingId })
        .from(ticketDocument)
        .where(eq(ticketDocument.sha256, sha256))
        .get()?.id;
    }
    if (bookingId === undefined) return null;
    const journeyId = firstJourney(bookingId);
    if (journeyId === undefined) return null;
    return { bookingId, journeyId, hasPdf: hasPdf(bookingId) };
  },

  async insertImport(b, j, legs, doc, initial) {
    return db.transaction((tx) => {
      const bookingId = tx.insert(booking).values(b).returning({ id: booking.id }).get().id;
      const journeyId = tx
        .insert(journey)
        .values({
          ...j,
          bookingId,
          status: initial.status,
          releaseReason: initial.releaseReason,
          releaseDate: initial.releaseDate,
          releaseAutomatic: initial.status === 'released' ? false : null,
        })
        .returning({ id: journey.id })
        .get().id;
      if (initial.evidence) {
        tx.insert(evidence)
          .values({
            journeyId,
            kind: 'note',
            filePath: null,
            text: null,
            recordedAt: j.createdAt,
            delayMinutes: initial.evidence.delayMinutes,
            cancelled: initial.evidence.cancelled,
          })
          .run();
      }
      for (const l of legs)
        tx.insert(leg)
          .values({ ...l, journeyId })
          .run();
      if (doc) tx.insert(ticketDocument).values(docValues(bookingId, doc)).run();
      return { journeyId };
    });
  },

  async attachDocument(bookingId, doc, gaps) {
    db.transaction((tx) => {
      tx.insert(ticketDocument).values(docValues(bookingId, doc)).run();
      const journeys = tx
        .select({ id: journey.id })
        .from(journey)
        .where(eq(journey.bookingId, bookingId))
        .all();
      if (gaps.delayRuleQuote) {
        tx.update(journey)
          .set({ delayRuleQuote: gaps.delayRuleQuote })
          .where(and(eq(journey.bookingId, bookingId), isNull(journey.delayRuleQuote)))
          .run();
      }
      for (const g of gaps.legs) {
        for (const j of journeys) {
          const same = and(eq(leg.journeyId, j.id), eq(leg.category, g.category), eq(leg.number, g.number));
          for (const [col, value] of [
            ['arrivalName', g.arrivalName],
            ['arrivalPlanned', g.arrivalPlanned],
            ['arrivalPlatform', g.arrivalPlatform],
            ['departurePlatform', g.departurePlatform],
          ] as const) {
            if (value === null) continue;
            tx.update(leg)
              .set({ [col]: value })
              .where(and(same, isNull(leg[col])))
              .run();
          }
        }
      }
    });
  },
};
