import { Stack } from 'expo-router';
import { colors } from '@/ui/theme';

// The list always sits below the detail, even when the detail is opened directly (after saving).
export const unstable_settings = { anchor: 'index' };

export default function TicketsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
  );
}
