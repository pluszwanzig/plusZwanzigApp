import { NativeModule, requireNativeModule } from 'expo';

export interface BackupFileEntry {
  /** Name in the archive, e.g. "files/tickets/abc.pdf". */
  name: string;
  uri: string;
}

declare class NativeToolsModule extends NativeModule<Record<never, never>> {
  /** Text of all pages, separated by line breaks. */
  extractText(uri: string): Promise<string>;
  /** Page as PNG in the cache (file://); delete after use. */
  renderPage(uri: string, index: number, dpi: number): Promise<string>;
  /** Raw bytes of the first Aztec code as Base64, or null. */
  readAztec(imageUri: string): Promise<string | null>;
  sha256(uri: string): Promise<string>;
  /**
   * Writes an encrypted backup (AES-256-GCM, key derived from the password via PBKDF2) to outUri.
   * Returns the size in bytes.
   */
  createBackup(password: string, dataJson: string, files: BackupFileEntry[], outUri: string): Promise<number>;
  /**
   * Verifies a backup and unpacks it into an empty folder (data.json, files/…).
   * Error codes: ERR_BACKUP_PASSWORD, ERR_BACKUP_FOREIGN, ERR_BACKUP_CORRUPT.
   */
  openBackup(password: string, uri: string, outDirUri: string): Promise<void>;
}

export default requireNativeModule<NativeToolsModule>('NativeTools');
