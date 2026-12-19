/**
 * Deleting journeys, evidence and all data. Database first, then files:
 * if deleting a file fails, at most an orphaned file remains, never a record without its file.
 */

export interface DeletionRepository {
  /** Files that go with the journey; `lastOfBooking`: the booking and its documents go with it too. */
  journeyFiles(journeyId: number): Promise<{ lastOfBooking: boolean; files: string[] } | null>;
  deleteJourney(journeyId: number, withBooking: boolean): Promise<void>;
  evidenceFile(evidenceId: number): Promise<{ file: string | null } | null>;
  deleteEvidence(evidenceId: number): Promise<void>;
  allFiles(): Promise<string[]>;
  /** All bookings, journeys, legs, evidence and documents; settings are kept. */
  deleteAll(): Promise<void>;
}

export interface DeletionDeps {
  repo: DeletionRepository;
  files: { delete(uri: string): void };
}

/** Deletes a journey with its evidence; if it is the booking's last journey, also the booking and PDF. */
export async function deleteJourney(deps: DeletionDeps, journeyId: number): Promise<boolean> {
  const plan = await deps.repo.journeyFiles(journeyId);
  if (!plan) return false;
  await deps.repo.deleteJourney(journeyId, plan.lastOfBooking);
  for (const f of plan.files) deps.files.delete(f);
  return true;
}

export async function deleteEvidence(deps: DeletionDeps, evidenceId: number): Promise<boolean> {
  const e = await deps.repo.evidenceFile(evidenceId);
  if (!e) return false;
  await deps.repo.deleteEvidence(evidenceId);
  if (e.file) deps.files.delete(e.file);
  return true;
}

export async function deleteEverything(deps: DeletionDeps): Promise<void> {
  const files = await deps.repo.allFiles();
  await deps.repo.deleteAll();
  for (const f of files) deps.files.delete(f);
}

/** Files in the app folder that have no (longer a) record. */
export function orphanFiles(existing: string[], referenced: string[]): string[] {
  const known = new Set(referenced);
  return existing.filter((f) => !known.has(f));
}

/**
 * Cleanup on startup: delete files without a record. They appear when the app is killed between copying and
 * recording, or when a migration removes records. Returns the number of deleted files.
 */
export async function cleanOrphanFiles(
  deps: DeletionDeps & { files: { list(): string[] } },
): Promise<number> {
  const orphans = orphanFiles(deps.files.list(), await deps.repo.allFiles());
  for (const f of orphans) deps.files.delete(f);
  return orphans.length;
}
