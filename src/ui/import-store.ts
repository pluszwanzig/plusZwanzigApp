import { create } from 'zustand';
import {
  importTicket,
  UnsupportedFileError,
  type IncomingFile,
  type PendingImport,
  type ReleaseAnswer,
  type ReviewForm,
  type SaveOutcome,
} from '@/usecases/import';
import { t } from '@/i18n';
import { statusError } from './journey-text';

type Phase = 'idle' | 'reading' | 'review' | 'saving' | 'error';

interface ImportState {
  phase: Phase;
  /** Counts imports; a result for a cancelled import is discarded. */
  run: number;
  pending: PendingImport | null;
  form: ReviewForm | null;
  /** "Train binding lifted?"; null until answered. */
  answer: ReleaseAnswer | null;
  error: string | null;
  start(file: IncomingFile): Promise<void>;
  /** "Type it in": empty form, ready immediately. */
  startManual(): void;
  setForm(form: ReviewForm): void;
  setAnswer(answer: ReleaseAnswer | null): void;
  /** Null when nothing was saved (error message in `error`). */
  save(): Promise<Exclude<SaveOutcome, { kind: 'invalid-release' }> | null>;
  cancel(): void;
}

/** State of a running import between screen 08 and 09. */
export const useImport = create<ImportState>((set, get) => ({
  phase: 'idle',
  run: 0,
  pending: null,
  form: null,
  answer: null,
  error: null,

  async start(file) {
    get().cancel();
    const run = get().run;
    set({ phase: 'reading', error: null });
    try {
      const pending = await importTicket.read(file);
      if (get().run !== run) {
        importTicket.discard(pending); // cancelled in the meantime
        return;
      }
      set({ phase: 'review', pending, form: pending.review.form, answer: null });
    } catch (e) {
      if (get().run !== run) return;
      const message = e instanceof UnsupportedFileError ? t('import.unsupportedFile') : t('import.readError');
      set({ phase: 'error', error: message, pending: null, form: null });
    }
  },

  startManual() {
    get().cancel();
    const pending = importTicket.manual();
    set({ phase: 'review', pending, form: pending.review.form, answer: null, error: null });
  },

  setForm(form) {
    set({ form });
  },

  setAnswer(answer) {
    set({ answer, error: null });
  },

  async save() {
    const { pending, form, answer } = get();
    if (!pending || !form) return null;
    set({ phase: 'saving', error: null });
    try {
      const outcome = await importTicket.save(pending, form, answer);
      if (outcome.kind === 'invalid-release') {
        const message =
          outcome.code === 'missing'
            ? t('review.release.missing')
            : outcome.code === 'delay'
              ? t('review.release.invalidDelay')
              : statusError(outcome.code);
        set({ phase: 'review', error: message });
        return null;
      }
      set({ phase: 'idle', pending: null, form: null, answer: null });
      return outcome;
    } catch {
      set({ phase: 'review', error: t('import.saveError') });
      return null;
    }
  },

  cancel() {
    const { pending, run } = get();
    if (pending) importTicket.discard(pending);
    set({ phase: 'idle', run: run + 1, pending: null, form: null, answer: null, error: null });
  },
}));
