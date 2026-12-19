import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@/i18n';
import { CameraIcon, ClockIcon, LockIcon, TicketIcon } from '@/ui/icons';
import { colors, fonts, fontSizes, radii, sizes, weights } from '@/ui/theme';
import { writeAppSetting } from '@/usecases/settings';

/** What +20 does, in the order of the setup screen. */
const FEATURES = [
  ['tickets', TicketIcon],
  ['proof', CameraIcon],
  ['deadlines', ClockIcon],
  ['offline', LockIcon],
] as const;

/** Screen 01: setup on first launch: what the app is for. */
export default function Setup() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const finish = (next: '/tickets' | '/import' | '/backup/restore') => {
    writeAppSetting('setupDone', true);
    router.replace('/tickets');
    if (next !== '/tickets') router.push(next);
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
      ]}
    >
      <View style={styles.logo}>
        <Text style={styles.logoText}>{t('app.name')}</Text>
      </View>
      <Text style={styles.headline}>{t('setup.headline')}</Text>
      <Text style={styles.intro}>{t('setup.intro')}</Text>

      <View style={styles.features}>
        {FEATURES.map(([key, Icon]) => (
          <View key={key} style={styles.feature}>
            <View style={styles.icon}>
              <Icon color={colors.text} size={22} />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>{t(`setup.features.${key}.title`)}</Text>
              <Text style={styles.featureBody}>{t(`setup.features.${key}.text`)}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.spacer} />
      <Pressable
        onPress={() => finish('/import')}
        accessibilityRole="button"
        style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
      >
        <Text style={styles.primaryText}>{t('setup.start')}</Text>
      </Pressable>
      <Pressable
        onPress={() => finish('/tickets')}
        accessibilityRole="button"
        style={styles.link}
        testID="setup-later"
      >
        <Text style={styles.linkText}>{t('setup.later')}</Text>
      </Pressable>
      <Pressable
        onPress={() => finish('/backup/restore')}
        accessibilityRole="button"
        style={styles.link}
        testID="setup-restore"
      >
        <Text style={styles.linkText}>{t('setup.restore')}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.board },
  content: { flexGrow: 1, paddingHorizontal: 24, gap: 20 },
  logo: {
    alignSelf: 'flex-start',
    backgroundColor: colors.delay,
    borderRadius: radii.card,
    paddingHorizontal: 18,
    paddingVertical: 6,
  },
  logoText: { fontFamily: fonts.mono, fontWeight: weights.semibold, fontSize: 48, color: colors.text },
  headline: {
    fontFamily: fonts.sans,
    fontWeight: weights.bold,
    fontSize: 32,
    lineHeight: 38,
    color: colors.onBoard,
  },
  intro: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 23, color: colors.onBoardSecondary },
  features: { gap: 16, marginTop: 4 },
  feature: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.delay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: { flex: 1, gap: 2 },
  featureTitle: { fontFamily: fonts.sans, fontWeight: weights.bold, fontSize: 17, color: colors.onBoard },
  featureBody: { fontFamily: fonts.sans, fontSize: fontSizes.body, color: colors.onBoardSecondary },
  spacer: { flexGrow: 1, minHeight: 16 },
  primary: {
    minHeight: 52,
    borderRadius: radii.button + 4,
    backgroundColor: colors.delay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.85 },
  primaryText: { fontFamily: fonts.sans, fontWeight: weights.bold, fontSize: 17, color: colors.text },
  link: { minHeight: sizes.touchMin, alignItems: 'center', justifyContent: 'center' },
  linkText: {
    fontFamily: fonts.sans,
    fontWeight: weights.semibold,
    fontSize: 16,
    color: colors.onBoard,
  },
});
