import NativeTools from '../../modules/native-tools';
import { fromBase64 } from '../lib/base64';
import type { BarcodeReader, PdfReader } from '../usecases/import/ports';

export const pdfReader: PdfReader = {
  extractText: (uri) => NativeTools.extractText(uri),
  renderPage: (uri, index, dpi) => NativeTools.renderPage(uri, index, dpi),
};

export const barcodeReader: BarcodeReader = {
  async readAztec(imageUri) {
    const b64 = await NativeTools.readAztec(imageUri);
    return b64 ? fromBase64(b64) : null;
  },
};
