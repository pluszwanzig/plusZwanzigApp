import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { applyLanguage, t } from '@/i18n';
import { Button, Card, Header, NavRow, SectionLabel, Sheet, text, TextButton } from '@/ui/components';
import { colors, sizes } from '@/ui/theme';
import { journeyActions } from '@/usecases/journeys';
import { useAppSettings, writeAppSetting } from '@/usecases/settings';

/** Screen 12: settings. */
export default function Settings() {
  const router = useRouter();
  const settings = useAppSettings();
  const [wipe, setWipe] = useState<'ask' | 'done' | 'error' | null>(null);
  if (!settings) return null;

  return (
    <ScrollView>
      <Header
        badge
        title={t('settings.title')}
        subtitle={t('settings.subtitle')}
        onHelp={() => router.push('/help')}
      />
      <View style={styles.body}>
        <SectionLabel>{t('settings.sectionDeadline')}</SectionLabel>
        <Card style={styles.card}>
          <View style={styles.settingText}>
            <Text style={text.strong}>{t('settings.deadline')}</Text>
            <Text style={text.small}>{t('settings.deadlineText')}</Text>
          </View>
          <View style={styles.settingText}>
            <Text style={text.strong}>{t('settings.soon')}</Text>
            <Text style={text.small}>{t('settings.soonText')}</Text>
          </View>
        </Card>

        <SectionLabel>{t('settings.sectionLanguage')}</SectionLabel>
        <Card style={styles.languages}>
          {(['system', 'de', 'en'] as const).map((lang) => (
            <Pressable
              key={lang}
              testID={`language-${lang}`}
              onPress={() => {
                writeAppSetting('language', lang);
                applyLanguage(lang);
              }}
              style={styles.settingRow}
              accessibilityRole="radio"
              accessibilityState={{ selected: settings.language === lang }}
            >
              <Text style={[text.body, styles.settingText]}>{t(`settings.language.${lang}`)}</Text>
              <View style={[styles.radio, settings.language === lang && styles.radioOn]} />
            </Pressable>
          ))}
        </Card>

        <SectionLabel>{t('settings.sectionBackup')}</SectionLabel>
        <View style={styles.buttons}>
          <Button
            variant="secondary"
            title={t('settings.export')}
            testID="settings-export"
            onPress={() => router.push('/backup/export')}
            style={styles.half}
          />
          <Button
            variant="secondary"
            title={t('settings.import')}
            testID="settings-import"
            onPress={() => router.push('/backup/restore')}
            style={styles.half}
          />
        </View>
        <Text style={text.small}>{t('settings.backupNote')}</Text>

        <SectionLabel>{t('settings.sectionData')}</SectionLabel>
        <TextButton
          title={t('settings.deleteAll')}
          variant="danger"
          testID="settings-delete-all"
          onPress={() => setWipe('ask')}
        />
        {wipe === 'done' && (
          <Text style={text.small} testID="delete-all-done">
            {t('settings.deleteAllDone')}
          </Text>
        )}
        {wipe === 'error' && <Text style={text.warning}>{t('detail.delete.error')}</Text>}

        <View style={styles.licenses}>
          <NavRow title={t('settings.help')} testID="settings-help" onPress={() => router.push('/help')} />
          <NavRow title={t('settings.licenses')} onPress={() => router.push('/licenses')} />
        </View>
      </View>

      <Sheet visible={wipe === 'ask'} onClose={() => setWipe(null)} title={t('settings.deleteAllTitle')}>
        <Text style={text.body}>{t('settings.deleteAllText')}</Text>
        <Button
          title={t('detail.delete.confirm')}
          testID="confirm-delete"
          variant="danger"
          onPress={() =>
            void journeyActions.deleteEverything().then(
              () => setWipe('done'),
              () => setWipe('error'),
            )
          }
        />
        <Button
          title={t('common.cancel')}
          testID="cancel"
          variant="secondary"
          onPress={() => setWipe(null)}
        />
      </Sheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: sizes.gutter, gap: 12 },
  card: { gap: 16 },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: sizes.touchMin },
  settingText: { flex: 1, gap: 2 },
  languages: { gap: 4 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.board },
  radioOn: { backgroundColor: colors.board, borderWidth: 6, borderColor: colors.onBoardSecondary },
  buttons: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  licenses: { marginTop: 12 },
});
