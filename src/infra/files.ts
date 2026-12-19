import { Directory, File, Paths } from 'expo-file-system';
import NativeTools from '../../modules/native-tools';
import type { BackupFiles } from '../usecases/backup/backup';
import type { FileStore } from '../usecases/import/ports';

const dirOf = (name: 'tickets' | 'evidence') => new Directory(Paths.document, name);

/**
 * The database stores only the path below the app folder ("tickets/x.pdf"), never the full URI:
 * Android may move the data folder (other user profile, migration), and the records stay valid.
 */
export function storedPath(uri: string): string {
  const base = Paths.document.uri.replace(/\/?$/, '/');
  if (!uri.startsWith(base)) throw new Error('File is not in the app folder');
  return uri.slice(base.length);
}

/** Full URI (file://) for a stored path. */
export function fileUri(stored: string): string {
  return new File(Paths.document, ...stored.split('/')).uri;
}

const randomName = (): string =>
  `${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffffffff).toString(36)}`;

async function copyInto(dirName: 'tickets' | 'evidence', srcUri: string, extension: string): Promise<string> {
  const dir = dirOf(dirName);
  if (!dir.exists) dir.create({ intermediates: true });
  const target = new File(dir, `${randomName()}.${extension}`);
  await new File(srcUri).copy(target); // asynchronous in SDK 58
  return target.uri;
}

const deleteDir = (dir: Directory) => {
  try {
    if (dir.exists) dir.delete();
  } catch {
    // already gone: nothing to do
  }
};

export const fileStore: FileStore & { copyToEvidence(srcUri: string, extension: string): Promise<string> } = {
  copyToEvidence: (srcUri, extension) => copyInto('evidence', srcUri, extension),
  copyToTickets: (srcUri, extension) => copyInto('tickets', srcUri, extension),
  delete(uri) {
    try {
      const f = new File(uri);
      if (f.exists) f.delete();
    } catch {
      // already gone or not our file: nothing to do
    }
  },
  sha256: (uri) => NativeTools.sha256(uri),
};

/** Files for export and restore; temporary folders live in the app cache. */
export const backupFiles: BackupFiles = {
  exists: (uri) => new File(uri).exists,
  sha256: (uri) => NativeTools.sha256(uri),
  makeTempDir() {
    const dir = new Directory(Paths.cache, `restore-${randomName()}`);
    dir.create({ intermediates: true });
    return dir.uri;
  },
  child: (dirUri, name) => new File(dirUri, ...name.split('/')).uri,
  readText: (uri) => new File(uri).text(),
  copyInto,
  delete: fileStore.delete,
  deleteDir: (uri) => deleteDir(new Directory(uri)),
  exportTarget(fileName) {
    const dir = new Directory(Paths.cache, 'backup');
    deleteDir(dir);
    dir.create({ intermediates: true });
    return new File(dir, fileName).uri;
  },
};

/** Remove leftovers from the last export or an aborted restore. */
export function cleanBackupCache(): void {
  for (const item of Paths.cache.list()) {
    if (item instanceof Directory && (item.name === 'backup' || item.name.startsWith('restore-')))
      deleteDir(item);
  }
}

/** All files in the ticket and evidence folders, as full URIs. */
export function listStoredFiles(): string[] {
  return (['tickets', 'evidence'] as const).flatMap((name) => {
    const dir = dirOf(name);
    return dir.exists ? dir.list().flatMap((f) => (f instanceof File ? [f.uri] : [])) : [];
  });
}

/** Delete leftovers of removed features (language pack of the former text recognition). */
export function cleanLegacyData(): void {
  deleteDir(new Directory(Paths.document, '..', 'no_backup', 'tesseract'));
}
