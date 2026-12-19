/** Journey actions wired to the real adapters, for the UI. */
import { clock } from '../../infra/clock';
import {
  deletionRepository,
  evidenceRepository,
  journeyRepository,
  markOpened,
} from '../../infra/db/journeys-repo';
import { cleanLegacyData, fileStore, listStoredFiles } from '../../infra/files';
import { pickImage } from '../../infra/images';
import { addEvidence, type EvidenceInput } from '../evidence/add-evidence';
import { changeStatus, type StatusAction } from './change-status';
import {
  cleanOrphanFiles,
  deleteEverything,
  deleteEvidence,
  deleteJourney,
  type DeletionDeps,
} from './delete';

const deletion: DeletionDeps = { repo: deletionRepository, files: fileStore };

export const journeyActions = {
  change: (id: number, action: StatusAction) => changeStatus({ repo: journeyRepository, clock }, id, action),
  opened: (id: number) => markOpened(id, clock.nowBerlin()),
  addEvidence: (id: number, input: EvidenceInput) =>
    addEvidence({ files: fileStore, repo: evidenceRepository, clock }, id, input),
  pickImage,
  /** Discard the cache copy of a picked but unsaved image. */
  discardImage: (uri: string) => fileStore.delete(uri),
  today: () => clock.nowBerlin().slice(0, 10),
  /** Permanently delete a journey with its evidence (plus booking and files if it is the booking's last journey). */
  delete: (id: number) => deleteJourney(deletion, id),
  deleteEvidence: (evidenceId: number) => deleteEvidence(deletion, evidenceId),
  /** Delete all tickets, evidence and files; settings are kept. */
  deleteEverything: () => deleteEverything(deletion),
  /** On startup: delete orphaned files and leftovers of removed features. */
  async cleanUp(): Promise<void> {
    cleanLegacyData();
    await cleanOrphanFiles({ repo: deletion.repo, files: { ...fileStore, list: listStoredFiles } });
  },
};

export { EmptyEvidenceError } from '../evidence/add-evidence';
export type { StatusAction, StatusResult } from './change-status';
export { quickActionTarget, useJourneyDetail, useJourneySections, useRouteSearch } from './queries';
export type { EvidenceItem, JourneyDetail } from './queries';
export { evidenceReminder } from './view';
export type { JourneyListItem } from './view';
