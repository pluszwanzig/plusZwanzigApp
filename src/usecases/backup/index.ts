/** Backup wired to the real adapters, for the UI. */
import { berlinToIso } from '@pluszwanzig/domain';
import { backupCrypto, pickBackupFile, shareBackup } from '../../infra/backup';
import { clock } from '../../infra/clock';
import { backupRepository } from '../../infra/db/backup-repo';
import { backupFiles, cleanBackupCache, fileStore } from '../../infra/files';
import { fromBase64, toBase64 } from '../../lib/base64';
import { exportBackup, restoreBackup, type BackupDeps } from './backup';

const deps: BackupDeps = {
  repo: backupRepository,
  files: backupFiles,
  crypto: backupCrypto,
  clock: { nowBerlin: clock.nowBerlin, nowIso: () => berlinToIso(clock.nowBerlin()) },
  base64: { encode: toBase64, decode: fromBase64 },
};

export const backup = {
  /** Create a backup and hand it to the share sheet. */
  async exportAndShare(password: string) {
    const result = await exportBackup(deps, password);
    await shareBackup(result.uri);
    return result;
  },
  pick: pickBackupFile,
  restore: (password: string, uri: string) => restoreBackup(deps, password, uri),
  /** Discard the picked copy in the cache. */
  discard: (uri: string) => fileStore.delete(uri),
};

export { cleanBackupCache };
export {
  CorruptBackupError,
  ForeignFileError,
  MIN_PASSWORD_LENGTH,
  MissingFileError,
  PasswordTooShortError,
  WrongPasswordError,
  type ExportResult,
  type RestoreResult,
} from './backup';
export { BackupFormatError, BackupTooNewError } from './format';
