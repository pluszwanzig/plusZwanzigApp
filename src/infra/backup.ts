import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import NativeTools from '../../modules/native-tools';
import {
  CorruptBackupError,
  ForeignFileError,
  WrongPasswordError,
  type BackupCrypto,
} from '../usecases/backup/backup';

/** Map error codes of the native module to the use case errors. */
async function nativeErrors<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === 'ERR_BACKUP_PASSWORD') throw new WrongPasswordError();
    if (code === 'ERR_BACKUP_FOREIGN') throw new ForeignFileError();
    if (code === 'ERR_BACKUP_CORRUPT') throw new CorruptBackupError(String((e as Error).message));
    throw e;
  }
}

/** AES-256-GCM with PBKDF2 in the native module (see BackupCrypto.kt). */
export const backupCrypto: BackupCrypto = {
  create: (password, json, files, out) =>
    nativeErrors(() => NativeTools.createBackup(password, json, files, out)),
  open: (password, uri, dir) => nativeErrors(() => NativeTools.openBackup(password, uri, dir)),
};

/** Hand the finished backup file to the share sheet. */
export const shareBackup = (uri: string): Promise<void> =>
  Sharing.shareAsync(uri, { mimeType: 'application/octet-stream' });

/** Pick a backup file (copy in the cache); null if cancelled. */
export async function pickBackupFile(): Promise<{ uri: string; name: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  const a = r.canceled ? undefined : r.assets[0];
  return a ? { uri: a.uri, name: a.name } : null;
}
