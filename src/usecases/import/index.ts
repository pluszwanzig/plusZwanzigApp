/** Import wired to the real device and database adapters, for the UI. */
import { clock } from '../../infra/clock';
import { ticketRepository } from '../../infra/db/tickets-repo';
import { fileStore } from '../../infra/files';
import { barcodeReader, pdfReader } from '../../infra/pdf';
import { pickPdf } from '../../infra/picker';
import { stations } from '../../infra/stations';
import { dateOf } from '@pluszwanzig/domain';
import type { ReviewForm } from './form';
import type { ReleaseAnswer } from './release-answer';
import {
  discardImport,
  readTicketFile,
  saveImport,
  startManual,
  type ImportDeps,
  type IncomingFile,
  type PendingImport,
} from './import-ticket';

const deps: ImportDeps = {
  pdf: pdfReader,
  barcode: barcodeReader,
  files: fileStore,
  repo: ticketRepository,
  clock,
  stations,
};

export const importTicket = {
  read: (file: IncomingFile) => readTicketFile(deps, file),
  save: (pending: PendingImport, form: ReviewForm, answer: ReleaseAnswer | null) =>
    saveImport(deps, pending, form, answer),
  /** Today in Berlin, for the question "train binding lifted?". */
  today: () => dateOf(clock.nowBerlin()),
  discard: (pending: PendingImport) => discardImport(deps, pending),
  /** Document picker; returns the incoming file for read(), or null if cancelled. */
  async pickPdf(): Promise<IncomingFile | null> {
    const f = await pickPdf();
    return f ? { ...f, source: 'pdf-picker' } : null;
  },
  /** "Type it in": empty form. */
  manual: () => startManual(deps),
};

export {
  addLeg,
  removeLeg,
  editField,
  editLeg,
  editStation,
  missingFields,
  type LegForm,
  type ReviewForm,
  type ReviewState,
} from './form';
export { asksForRelease, releaseDateRange, type ReleaseAnswer } from './release-answer';
export {
  importKind,
  UnsupportedFileError,
  type IncomingFile,
  type PendingImport,
  type SaveOutcome,
} from './import-ticket';
