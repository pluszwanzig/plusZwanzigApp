import * as DocumentPicker from 'expo-document-picker';

/** PDF via the document picker; a copy in the app cache, or null if cancelled. */
export async function pickPdf(): Promise<{ uri: string; mimeType: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
  const a = r.canceled ? undefined : r.assets[0];
  return a ? { uri: a.uri, mimeType: a.mimeType ?? 'application/pdf' } : null;
}
