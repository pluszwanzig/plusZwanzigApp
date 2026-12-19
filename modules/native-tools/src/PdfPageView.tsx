import { requireNativeView } from 'expo';
import type { ViewProps } from 'react-native';

export interface PdfPageViewProps extends ViewProps {
  /** file:// URI of a PDF file */
  source: string;
  page?: number;
}

const NativeView = requireNativeView<PdfPageViewProps>('NativeTools');

/** A PDF page unchanged, zoomable (pinch), double tap to zoom in/reset. */
export function PdfPageView(props: PdfPageViewProps) {
  return <NativeView page={0} {...props} />;
}
