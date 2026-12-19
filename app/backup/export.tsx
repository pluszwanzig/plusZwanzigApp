import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { formatBytes } from '@/lib/format';
import { t } from '@/i18n';
import { Button, Card, FormScrollView, Header, Hint, text, useBottomPadding } from '@/ui/components';
import { PasswordField } from '@/ui/password-field';
import { colors, sizes } from '@/ui/theme';
import { backup, MIN_PASSWORD_LENGTH, MissingFileError } from '@/usecases/backup';

type Phase = { kind: 'form'; error?: string } | { kind: 'busy' } | { kind: 'done'; message: string };

/** Export backup: password twice, then the encrypted file goes to the share menu. */
export default function ExportBackup() {
  const bottomPadding = useBottomPadding();
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'form' });

  const start = async () => {
    if (password.length < MIN_PASSWORD_LENGTH) {
      return setPhase({
        kind: 'form',
        error: t('backup.passwordTooShort', { n: MIN_PASSWORD_LENGTH }),
      });
    }
    if (password !== repeat) return setPhase({ kind: 'form', error: t('backup.passwordMismatch') });
    setPhase({ kind: 'busy' });
    try {
      const r = await backup.exportAndShare(password);
      setPassword('');
      setRepeat('');
      setPhase({
        kind: 'done',
        message: t('backup.exportDone', { journeys: r.journeys, size: formatBytes(r.bytes) }),
      });
    } catch (e) {
      console.warn('Backup', e);
      setPhase({
        kind: 'form',
        error: e instanceof MissingFileError ? t('backup.exportMissingFile') : t('backup.exportError'),
      });
    }
  };

  return (
    <FormScrollView contentContainerStyle={bottomPadding}>
      <Header
        onBack={() => router.back()}
        title={t('backup.exportTitle')}
        subtitle={t('backup.exportSubtitle')}
      />
      <View style={styles.body}>
        {phase.kind === 'done' ? (
          <Card tone="ok">
            <Text style={text.body} testID="export-done">
              {phase.message}
            </Text>
          </Card>
        ) : (
          <>
            <PasswordField
              label={t('backup.password')}
              value={password}
              onChange={setPassword}
              testID="password"
              autoComplete="new-password"
              editable={phase.kind !== 'busy'}
            />
            <PasswordField
              label={t('backup.passwordRepeat')}
              value={repeat}
              onChange={setRepeat}
              testID="password-repeat"
              autoComplete="new-password"
              editable={phase.kind !== 'busy'}
              onSubmit={() => void start()}
            />
            <Text style={text.small}>{t('backup.passwordRule', { n: MIN_PASSWORD_LENGTH })}</Text>
            <Hint>
              <Text style={text.strong}>{t('backup.passwordWarning')}</Text>
            </Hint>
            {phase.kind === 'form' && phase.error && <Text style={text.warning}>{phase.error}</Text>}
            {phase.kind === 'busy' ? (
              <View style={styles.busy}>
                <ActivityIndicator color={colors.board} />
                <Text style={text.body}>{t('backup.exportBusy')}</Text>
              </View>
            ) : (
              <Button title={t('backup.exportStart')} testID="export-start" onPress={() => void start()} />
            )}
          </>
        )}
      </View>
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: sizes.gutter, gap: 12 },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: sizes.buttonMinHeight },
});
