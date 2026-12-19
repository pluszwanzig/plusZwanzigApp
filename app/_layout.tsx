import { Stack, useRouter } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { applyLanguage, t } from '@/i18n';
import { StatusBarBackdrop } from '@/ui/components';
import { useImport } from '@/ui/import-store';
import { colors, fonts, fontSizes } from '@/ui/theme';
import { useAppStart } from '@/usecases/app-start';
import { cleanBackupCache } from '@/usecases/backup';
import { journeyActions } from '@/usecases/journeys';
import { registerQuickAction, useQuickActionRouting } from '@/usecases/quick-action';
import { readLanguage } from '@/usecases/settings';

export default function RootLayout() {
  return (
    <ShareIntentProvider>
      <StatusBar style="light" />
      <Gate />
    </ShareIntentProvider>
  );
}

/** Database first, then the app and incoming files. */
function Gate() {
  const start = useAppStart();
  if (start.state !== 'ready') {
    return (
      <View style={styles.center}>
        {start.state === 'loading' ? (
          <ActivityIndicator color={colors.onBoard} />
        ) : (
          <Text style={styles.error}>{t('common.dbError')}</Text>
        )}
      </View>
    );
  }
  return <Ready />;
}

/**
 * Database is ready: apply the stored language. Changing the language rebuilds the screens (key), so
 * every text is shown in the new language; navigation starts again at the ticket list.
 */
function Ready() {
  const { i18n } = useTranslation();
  useEffect(() => applyLanguage(readLanguage()), []);
  return (
    <>
      <ShareHandler />
      <QuickActionHandler />
      <Housekeeping />
      <Stack
        key={i18n.language}
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
      >
        <Stack.Screen name="help" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack>
      <StatusBarBackdrop />
    </>
  );
}

/** Instead of a crash: a calm screen with "reload". Data is in the database and stays untouched. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  console.warn('UI error', error);
  return (
    <View style={styles.center} testID="crash">
      <Text style={styles.crashTitle}>{t('common.crashTitle')}</Text>
      <Text style={styles.error}>{t('common.crashText')}</Text>
      <Pressable onPress={() => void retry()} accessibilityRole="button" style={styles.retry}>
        <Text style={styles.retryText}>{t('common.crashRetry')}</Text>
      </Pressable>
    </View>
  );
}

/** Route a PDF received via the share menu to the review screen. */
function ShareHandler() {
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const startImport = useImport((s) => s.start);

  useEffect(() => {
    const file = shareIntent.files?.[0];
    if (!hasShareIntent || !file) return;
    resetShareIntent();
    void startImport({ uri: file.path, mimeType: file.mimeType, source: 'pdf-share' });
    router.push('/import/review');
  }, [hasShareIntent, shareIntent, resetShareIntent, startImport, router]);

  return null;
}

/** Register the quick action and route to it when tapped (only after the migration). */
function QuickActionHandler() {
  useQuickActionRouting();
  const { i18n } = useTranslation();
  useEffect(() => {
    void registerQuickAction(t('app.quickActionShow'));
  }, [i18n.language]);
  return null;
}

/** After the migration: delete orphaned files and leftovers of old backups. */
function Housekeeping() {
  useEffect(() => {
    cleanBackupCache();
    void journeyActions.cleanUp().catch((e: unknown) => console.warn('Cleanup failed', e));
  }, []);
  return null;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.board,
    padding: 24,
  },
  error: { color: colors.onBoard, fontFamily: fonts.sans, fontSize: fontSizes.body, textAlign: 'center' },
  crashTitle: {
    color: colors.onBoard,
    fontFamily: fonts.sans,
    fontWeight: '700',
    fontSize: fontSizes.title,
    textAlign: 'center',
    marginBottom: 12,
  },
  retry: {
    marginTop: 24,
    minHeight: 48,
    paddingHorizontal: 28,
    borderRadius: 24,
    backgroundColor: colors.delay,
    justifyContent: 'center',
  },
  retryText: { color: colors.text, fontFamily: fonts.sans, fontWeight: '700', fontSize: 16 },
});
