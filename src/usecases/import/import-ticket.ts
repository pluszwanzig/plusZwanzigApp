/**
 * "Import ticket" use case: PDF (share sheet, document picker) or typing it in.
 *
 * Read PDF: read text, render page 1, read Aztec, parse, merge.
 * Then:     match stations, check for duplicates.
 * Save:     copy file into the ticket folder, checksum the copy, write rows, clear cache.
 */
import {
  berlinToIso,
  dateOf,
  matchStation,
  TransitionError,
  type LocalDateTime,
  type TransitionErrorCode,
} from '@pluszwanzig/domain';
import {
  mergeDrafts,
  parseBarcode,
  parseTicketText,
  type BarcodeDraft,
  type TicketDraft,
} from '@pluszwanzig/ticket-parser';
import { formFromDraft, missingFields, rowsFromForm, type ReviewForm, type ReviewState } from './form';
import { asksForRelease, initialStatus, InvalidDelayError, type ReleaseAnswer } from './release-answer';
import type {
  BarcodeReader,
  BookingRow,
  Clock,
  DocumentGaps,
  DocumentRow,
  DuplicateHit,
  FileStore,
  InitialStatus,
  PdfReader,
  Stations,
  TicketRepository,
} from './ports';

export interface ImportDeps {
  pdf: PdfReader;
  barcode: BarcodeReader;
  files: FileStore;
  repo: TicketRepository;
  clock: Clock;
  stations: Stations;
}

export interface IncomingFile {
  /** Copy in the cache (from the share sheet or the document picker). */
  uri: string;
  mimeType: string;
  source: Exclude<BookingRow['importSource'], 'manual'>;
}

export interface PendingImport {
  /** null for "type it in". */
  file: IncomingFile | null;
  sha256: string | null;
  barcodeRaw: Uint8Array | null;
  review: ReviewState;
  duplicate: DuplicateHit | null;
}

export type SaveOutcome =
  | { kind: 'created'; journeyId: number }
  | { kind: 'attached'; journeyId: number }
  | { kind: 'duplicate'; journeyId: number }
  /** The answer to "train binding lifted?" is missing or breaks the rules; nothing was saved. */
  | { kind: 'invalid-release'; code: TransitionErrorCode | 'missing' | 'delay' };

export class UnsupportedFileError extends Error {
  constructor(readonly mimeType: string) {
    super(`Unsupported file type: ${mimeType}`);
  }
}

/** Resolution for the barcode (S2: 300 dpi leaves headroom and is faster than 600). */
const RENDER_DPI = 300;

const PDF = 'application/pdf';

export async function readTicketFile(deps: ImportDeps, file: IncomingFile): Promise<PendingImport> {
  if (file.mimeType !== PDF) throw new UnsupportedFileError(file.mimeType);
  const { draft, barcodeRaw } = await readPdf(deps, file);

  const sha256 = await deps.files.sha256(file.uri);
  const review = formFromDraft(draft, deps.stations.index());
  const duplicate = await deps.repo.findDuplicate({
    orderNumber: review.form.orderNumber || null,
    ticketCode: review.form.ticketCode || null,
    sha256,
  });
  return { file, sha256, barcodeRaw, review, duplicate };
}

/** Kind of the running import, for the UI. */
export function importKind(pending: PendingImport): 'pdf' | 'manual' {
  return pending.file ? 'pdf' : 'manual';
}

/** "Type it in": empty form without a file. */
export function startManual(deps: Pick<ImportDeps, 'stations'>): PendingImport {
  const review = formFromDraft({ layout: 'unknown', legs: [], warnings: [] }, deps.stations.index());
  return {
    file: null,
    sha256: null,
    barcodeRaw: null,
    review: { ...review, layoutKnown: true },
    duplicate: null,
  };
}

function decodeBarcode(raw: Uint8Array | null, warnings: string[]): BarcodeDraft | undefined {
  if (!raw) {
    warnings.push('No barcode found');
    return undefined;
  }
  try {
    return parseBarcode(raw).draft;
  } catch {
    warnings.push('Barcode not readable');
    return undefined;
  }
}

async function readPdf(
  deps: ImportDeps,
  file: IncomingFile,
): Promise<{ draft: TicketDraft; barcodeRaw: Uint8Array | null }> {
  const warnings: string[] = [];
  const text = await deps.pdf.extractText(file.uri);

  let barcodeRaw: Uint8Array | null = null;
  const image = await deps.pdf.renderPage(file.uri, 0, RENDER_DPI);
  try {
    barcodeRaw = await deps.barcode.readAztec(image);
  } finally {
    deps.files.delete(image);
  }

  const barcodeDraft = decodeBarcode(barcodeRaw, warnings);
  const textDraft: TicketDraft | undefined = text ? parseTicketText(text) : undefined;
  const draft = mergeDrafts(textDraft, barcodeDraft);
  draft.warnings.push(...warnings);
  return { draft, barcodeRaw };
}

export async function saveImport(
  deps: ImportDeps,
  pending: PendingImport,
  form: ReviewForm,
  answer: ReleaseAnswer | null = null,
): Promise<SaveOutcome> {
  const { file } = pending;
  const duplicate = await deps.repo.findDuplicate({
    orderNumber: form.orderNumber.trim() || null,
    ticketCode: form.ticketCode.trim() || null,
    sha256: pending.sha256,
  });
  // A PDF completes a booking without a PDF; anything else for a known booking is a duplicate.
  if (duplicate && (duplicate.hasPdf || !file)) {
    if (file) deps.files.delete(file.uri);
    return { kind: 'duplicate', journeyId: duplicate.journeyId };
  }

  // Prepare everything that can fail first, then copy.
  const now = deps.clock.nowBerlin();
  const rows = duplicate ? null : rowsFromForm(form, file?.source ?? 'manual', now);
  // The answer only matters for a new journey; an attached PDF leaves the existing status alone.
  let initial: InitialStatus | null = null;
  if (!duplicate) {
    const status = statusFromAnswer(form, answer, now);
    // Nothing copied yet; the cache copy stays for the corrected attempt.
    if ('code' in status) return { kind: 'invalid-release', code: status.code };
    initial = status;
  }
  if (!file) return { kind: 'created', ...(await insertRows(deps, rows!, null, initial!)) };

  const stored = await deps.files.copyToTickets(file.uri, 'pdf');
  try {
    const sha = await deps.files.sha256(stored);
    if (sha !== pending.sha256) throw new Error('Checksum of the copy does not match');
    const doc = {
      kind: 'original-pdf' as const,
      filePath: stored,
      sha256: sha,
      barcodeRaw: pending.barcodeRaw,
      importedAt: berlinToIso(now),
    };

    if (duplicate) {
      await deps.repo.attachDocument(duplicate.bookingId, doc, gapsFromForm(form, file.source, now));
      deps.files.delete(file.uri);
      return { kind: 'attached', journeyId: duplicate.journeyId };
    }

    const { journeyId } = await insertRows(deps, rows!, doc, initial!);
    deps.files.delete(file.uri);
    return { kind: 'created', journeyId };
  } catch (e) {
    deps.files.delete(stored);
    throw e;
  }
}

/** What an attached PDF may contribute to an existing journey. */
function gapsFromForm(form: ReviewForm, source: IncomingFile['source'], now: LocalDateTime): DocumentGaps {
  const delayRuleQuote = form.delayRuleQuote.trim() || null;
  // Incomplete form: only the wording, no train data.
  if (missingFields(form).length) return { delayRuleQuote, legs: [] };
  const legs = rowsFromForm(form, source, now).legs.map((l) => ({
    category: l.category,
    number: l.number,
    arrivalName: l.arrivalName,
    arrivalPlanned: l.arrivalPlanned,
    arrivalPlatform: l.arrivalPlatform,
    departurePlatform: l.departurePlatform,
  }));
  return { delayRuleQuote, legs };
}

function statusFromAnswer(
  form: ReviewForm,
  answer: ReleaseAnswer | null,
  now: LocalDateTime,
): InitialStatus | { code: TransitionErrorCode | 'missing' | 'delay' } {
  if (!answer && asksForRelease(form, dateOf(now))) return { code: 'missing' };
  try {
    return initialStatus(form, answer, now);
  } catch (e) {
    if (e instanceof TransitionError) return { code: e.code };
    if (e instanceof InvalidDelayError) return { code: 'delay' };
    throw e;
  }
}

async function insertRows(
  deps: ImportDeps,
  rows: ReturnType<typeof rowsFromForm>,
  doc: DocumentRow | null,
  initial: InitialStatus,
): Promise<{ journeyId: number }> {
  const index = deps.stations.index();
  const eva = (name: string | null): number | null => {
    if (!name) return null;
    const m = matchStation(name, index);
    return m.kind === 'exact' || m.kind === 'normalized' ? m.candidates[0].eva : null;
  };
  const legs = rows.legs.map((l) => ({
    ...l,
    departureEva: eva(l.departureName),
    arrivalEva: eva(l.arrivalName),
  }));
  const journey = {
    ...rows.journey,
    fromEva: rows.journey.fromEva ?? eva(rows.journey.fromName),
    toEva: rows.journey.toEva ?? eva(rows.journey.toName),
  };
  return deps.repo.insertImport(rows.booking, journey, legs, doc, initial);
}

/** Cancel import: delete the cache copy. */
export function discardImport(deps: Pick<ImportDeps, 'files'>, pending: PendingImport): void {
  if (pending.file) deps.files.delete(pending.file.uri);
}
