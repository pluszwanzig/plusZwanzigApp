import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { colors } from '@/ui/theme';
import { quickActionTarget } from '@/usecases/quick-action';

/** Quick action target: control mode of the most recently opened, still usable journey, otherwise the list. */
export default function LastJourney() {
  const router = useRouter();
  useEffect(() => {
    void quickActionTarget().then((id) =>
      id === null
        ? router.replace('/tickets')
        : router.replace({ pathname: '/control/[id]', params: { id: String(id) } }),
    );
  }, [router]);
  return <View style={{ flex: 1, backgroundColor: colors.controlBackground }} />;
}
