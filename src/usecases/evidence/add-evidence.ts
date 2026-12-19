/** "Add evidence" use case (screen 07). */
import { berlinToIso, type LocalDateTime } from '@pluszwanzig/domain';

export interface EvidenceInput {
  /** Photo from the camera or image from the gallery (copy in the cache), or none. */
  image?: { uri: string; source: 'photo' | 'screenshot' };
  note?: string;
  delayMinutes?: number | null;
  cancelled?: boolean;
}

export interface EvidenceRow {
  journeyId: number;
  kind: 'note' | 'photo' | 'screenshot';
  filePath: string | null;
  text: string | null;
  recordedAt: string;
  delayMinutes: number | null;
  cancelled: boolean;
}

export interface EvidenceDeps {
  files: { copyToEvidence(srcUri: string, extension: string): Promise<string>; delete(uri: string): void };
  repo: { insertEvidence(row: EvidenceRow): Promise<void> };
  clock: { nowBerlin(): LocalDateTime };
}

export class EmptyEvidenceError extends Error {
  constructor() {
    super('Evidence without content');
  }
}

const extensionOf = (uri: string): string =>
  /\.([a-z0-9]{2,5})(?:\?|$)/i.exec(uri)?.[1]?.toLowerCase() ?? 'jpg';

export async function addEvidence(
  deps: EvidenceDeps,
  journeyId: number,
  input: EvidenceInput,
): Promise<void> {
  const note = input.note?.trim() || null;
  const minutes = input.delayMinutes ?? null;
  if (minutes !== null && (!Number.isInteger(minutes) || minutes < 0 || minutes > 9999)) {
    throw new Error(`Invalid delay: ${minutes}`);
  }
  const cancelled = !!input.cancelled;
  if (!input.image && !note && minutes === null && !cancelled) throw new EmptyEvidenceError();

  let filePath: string | null = null;
  if (input.image) filePath = await deps.files.copyToEvidence(input.image.uri, extensionOf(input.image.uri));
  try {
    await deps.repo.insertEvidence({
      journeyId,
      kind: input.image?.source ?? 'note',
      filePath,
      text: note,
      recordedAt: berlinToIso(deps.clock.nowBerlin()),
      delayMinutes: minutes,
      cancelled,
    });
  } catch (e) {
    if (filePath) deps.files.delete(filePath);
    throw e;
  }
  if (input.image) deps.files.delete(input.image.uri);
}
