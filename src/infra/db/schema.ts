/**
 * Database schema (Drizzle, SQLite). Change only via a new migration: `npm run db:generate`.
 *
 * Conventions:
 * - Money amounts in cents.
 * - Timestamps as ISO text with the Europe/Berlin offset, e.g. "2026-12-19T06:19:00+01:00".
 * - Calendar dates as "YYYY-MM-DD".
 * - `sources` holds, as JSON, the origin of every extracted field: { "field": "pdf-text" | "barcode" | "manual" }.
 */
import { relations } from 'drizzle-orm';
import { customType, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Raw bytes as BLOB; expo-sqlite reads and writes Uint8Array (Buffer does not exist under Hermes). */
const bytes = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => 'blob' });

const id = () => integer('id').primaryKey({ autoIncrement: true });
/** Set by the code (Berlin time with offset), not by SQLite (which only knows UTC). */
const createdAt = () => text('created_at').notNull();

/** One order with Deutsche Bahn. */
export const booking = sqliteTable(
  'booking',
  {
    id: id(),
    orderNumber: text('order_number'),
    ticketCode: text('ticket_code'),
    bookedAt: text('booked_at'),
    totalPriceCents: integer('total_price_cents'),
    travelerName: text('traveler_name'),
    importSource: text('import_source', {
      enum: ['pdf-share', 'pdf-picker', 'manual'],
    }).notNull(),
    sources: text('sources', { mode: 'json' }).$type<Record<string, string>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('booking_order_ticket_uq').on(t.orderNumber, t.ticketCode)],
);

/** One file belonging to the order. The original PDF is never modified. */
export const ticketDocument = sqliteTable(
  'ticket_document',
  {
    id: id(),
    bookingId: integer('booking_id')
      .notNull()
      .references(() => booking.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['original-pdf'] }).notNull(),
    filePath: text('file_path').notNull(),
    sha256: text('sha256').notNull(),
    barcodeRaw: bytes('barcode_raw'),
    importedAt: text('imported_at').notNull(),
  },
  (t) => [index('ticket_document_booking_idx').on(t.bookingId)],
);

/** One journey in one direction; the unit for status and deadline. */
export const journey = sqliteTable(
  'journey',
  {
    id: id(),
    bookingId: integer('booking_id')
      .notNull()
      .references(() => booking.id, { onDelete: 'cascade' }),
    fromName: text('from_name').notNull(),
    fromEva: integer('from_eva'),
    toName: text('to_name').notNull(),
    toEva: integer('to_eva'),
    via: text('via'),
    offer: text('offer'),
    travelClass: integer('travel_class'),
    discount: text('discount'),
    printedValidFrom: text('printed_valid_from').notNull(),
    printedValidUntil: text('printed_valid_until').notNull(),
    travelDate: text('travel_date').notNull(),
    status: text('status', { enum: ['planned', 'released', 'redeemed'] })
      .notNull()
      .default('planned'),
    releaseReason: text('release_reason', {
      enum: ['delay20', 'cancelled', 'missedConnection', 'earlyDeparture', 'goodwill', 'other'],
    }),
    releaseDate: text('release_date'),
    releaseAutomatic: integer('release_automatic', { mode: 'boolean' }),
    redeemedAt: text('redeemed_at'),
    redeemedPrevious: text('redeemed_previous', { enum: ['planned', 'released'] }),
    /** Verbatim notice from the ticket for the proof page. */
    delayRuleQuote: text('delay_rule_quote'),
    lastOpenedAt: text('last_opened_at'),
    sources: text('sources', { mode: 'json' }).$type<Record<string, string>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('journey_booking_idx').on(t.bookingId), index('journey_status_idx').on(t.status)],
);

/** One train (leg) within a journey. */
export const leg = sqliteTable(
  'leg',
  {
    id: id(),
    journeyId: integer('journey_id')
      .notNull()
      .references(() => journey.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    category: text('category').notNull(),
    number: text('number').notNull(),
    departureName: text('departure_name'),
    departureEva: integer('departure_eva'),
    departurePlanned: text('departure_planned'),
    departurePlatform: text('departure_platform'),
    arrivalName: text('arrival_name'),
    arrivalEva: integer('arrival_eva'),
    arrivalPlanned: text('arrival_planned'),
    arrivalPlatform: text('arrival_platform'),
    trainBound: integer('train_bound', { mode: 'boolean' }).notNull().default(false),
    coach: text('coach'),
    seat: text('seat'),
    reservationNumber: text('reservation_number'),
    sources: text('sources', { mode: 'json' }).$type<Record<string, string>>().notNull().default({}),
  },
  (t) => [uniqueIndex('leg_journey_position_uq').on(t.journeyId, t.position)],
);

/** One evidence item for a journey. */
export const evidence = sqliteTable(
  'evidence',
  {
    id: id(),
    journeyId: integer('journey_id')
      .notNull()
      .references(() => journey.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['note', 'photo', 'screenshot'] }).notNull(),
    filePath: text('file_path'),
    text: text('text'),
    recordedAt: text('recorded_at').notNull(),
    delayMinutes: integer('delay_minutes'),
    cancelled: integer('cancelled', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [index('evidence_journey_idx').on(t.journeyId)],
);

/** Settings as key and value (JSON). */
export const setting = sqliteTable('setting', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
});

export const bookingRelations = relations(booking, ({ many }) => ({
  journeys: many(journey),
  documents: many(ticketDocument),
}));

export const ticketDocumentRelations = relations(ticketDocument, ({ one }) => ({
  booking: one(booking, { fields: [ticketDocument.bookingId], references: [booking.id] }),
}));

export const journeyRelations = relations(journey, ({ one, many }) => ({
  booking: one(booking, { fields: [journey.bookingId], references: [booking.id] }),
  legs: many(leg),
  evidence: many(evidence),
}));

export const legRelations = relations(leg, ({ one }) => ({
  journey: one(journey, { fields: [leg.journeyId], references: [journey.id] }),
}));

export const evidenceRelations = relations(evidence, ({ one }) => ({
  journey: one(journey, { fields: [evidence.journeyId], references: [journey.id] }),
}));
