/** Interfaces between the import pipeline and the infrastructure. Implemented in src/infra, faked in tests. */
import type { LocalDate, LocalDateTime, ReleaseReason, StationIndex } from '@pluszwanzig/domain';

export interface PdfReader {
  extractText(uri: string): Promise<string>;
  /** Page as an image (file://), to be deleted by the caller. */
  renderPage(uri: string, index: number, dpi: number): Promise<string>;
}

export interface BarcodeReader {
  /** Raw bytes of the Aztec code, or null. */
  readAztec(imageUri: string): Promise<Uint8Array | null>;
}

export interface FileStore {
  /** Copies a file into the app's ticket folder and returns the new URI. */
  copyToTickets(srcUri: string, extension: string): Promise<string>;
  delete(uri: string): void;
  sha256(uri: string): Promise<string>;
}

export interface DuplicateHit {
  bookingId: number;
  journeyId: number;
  hasPdf: boolean;
}

export interface BookingRow {
  orderNumber: string | null;
  ticketCode: string | null;
  bookedAt: string | null;
  totalPriceCents: number | null;
  travelerName: string | null;
  importSource: 'pdf-share' | 'pdf-picker' | 'manual';
  sources: Record<string, string>;
  createdAt: string;
}

export interface JourneyRow {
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
  delayRuleQuote: string | null;
  sources: Record<string, string>;
  createdAt: string;
}

export interface LegRow {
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

export interface DocumentRow {
  kind: 'original-pdf';
  filePath: string;
  sha256: string;
  barcodeRaw: Uint8Array | null;
  importedAt: string;
}

export interface DocumentGaps {
  delayRuleQuote: string | null;
  legs: Pick<
    LegRow,
    'category' | 'number' | 'arrivalName' | 'arrivalPlanned' | 'arrivalPlatform' | 'departurePlatform'
  >[];
}

/** Status a journey is stored with: planned, or with the train binding already lifted. */
export interface InitialStatus {
  status: 'planned' | 'released';
  releaseReason: ReleaseReason | null;
  releaseDate: LocalDate | null;
  /** Delay or cancellation, stored as the first evidence (recorded at the journey's createdAt). */
  evidence: { delayMinutes: number | null; cancelled: boolean } | null;
}

export interface TicketRepository {
  findDuplicate(q: {
    orderNumber: string | null;
    ticketCode: string | null;
    sha256: string | null;
  }): Promise<DuplicateHit | null>;
  insertImport(
    booking: BookingRow,
    journey: JourneyRow,
    legs: LegRow[],
    /** Missing for "type it in". */
    doc: DocumentRow | null,
    initial: InitialStatus,
  ): Promise<{ journeyId: number }>;
  /**
   * Attach a document (PDF to a typed-in journey). Only fills gaps:
   * the train-binding wording and empty leg fields (arrival, platforms) of the same train; nothing is overwritten.
   */
  attachDocument(bookingId: number, doc: DocumentRow, gaps: DocumentGaps): Promise<void>;
}

export interface Clock {
  nowBerlin(): LocalDateTime;
}

export interface Stations {
  index(): StationIndex;
}
