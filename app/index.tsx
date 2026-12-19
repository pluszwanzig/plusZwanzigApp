import { Redirect } from 'expo-router';
import { needsSetup } from '@/usecases/app-start';

/** First launch: setup (screen 01), otherwise the ticket list. */
export default function Index() {
  return <Redirect href={needsSetup() ? '/setup' : '/tickets'} />;
}
