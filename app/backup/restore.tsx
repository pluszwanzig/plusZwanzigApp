import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { t } from '@/i18n';
import { Button, Card, FormScrollView, Header, text, TextButton, useBottomPadding } from '@/ui/components';
import { PasswordField } from '@/ui/password-field';
import { colors, sizes } from '@/ui/theme';
import {
  backup,
  BackupFormatError,
  BackupTooNewError,
  CorruptBackupError,
  ForeignFileError,
  WrongPasswordError,
} from '@/usecases/backup';

type Phase =
  { kind: 'form'; error?: string } | { kind: 'busy' } | { kind: 'done'; message: string; settings: boolean };

function errorText(e: unknown): string {
  if (e instanceof WrongPasswordError) return t('backup.restoreWrongPassword');
  if (e instanceof ForeignFileError) return t('backup.restoreForeign');
  if (e instanceof BackupTooNewError) return t('backup.restoreTooNew');
  if (e instanceof CorruptBackupError || e instanceof BackupFormatError) return t('backup.restoreCorrupt');
  return t('backup.restoreError');
}

/** Import backup: pick a file, enter the password, verify, merge. */
export default function RestoreBackup() {
  const bottomPadding = useBottomPadding();
  const router = useRouter();
  const [file, setFile] = useState<{ uri: string; name: string } | null>(null);
  const [password, setPassword] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'form' });

  // Delete the picked copy in the cache when leaving.
  const picked = useRef<string | null>(null);
  useEffect(() => {
    picked.current = file?.uri ?? null;
  }, [file]);
  useEffect(
    () => () => {
      if (picked.current) backup.discard(picked.current);
    },
    [],
  );

  const pick = async () => {
    const f = await backup.pick();
    if (!f) return;
    if (file) backup.discard(file.uri);
    setFile(f);
    setPhase({ kind: 'form' });
  };

  const start = async () => {
    if (!file || !password) return;
    setPhase({ kind: 'busy' });
    try {
      const r = await backup.restore(password, file.uri);
      setPassword('');
      // After success the copy is no longer needed; on errors it stays for another attempt.
      backup.discard(file.uri);
      setFile(null);
      setPhase({
        kind: 'done',
        message: t('backup.restoreDone', { added: r.added, skipped: r.skipped }),
        settings: r.settingsRestored,
      });
    } catch (e) {
      console.warn('Backup', e);
      // Wrong password: clear the field so the user retypes instead of appending to the old one.
      if (e instanceof WrongPasswordError) setPassword('');
      setPhase({ kind: 'form', error: errorText(e) });
    }
  };

  return (
    <FormScrollView contentContainerStyle={bottomPadding}>
      <Header
        onBack={() => router.back()}
        title={t('backup.restoreTitle')}
        subtitle={t('backup.restoreSubtitle')}
      />
      <View style={styles.body}>
        {phase.kind === 'done' ? (
          <>
            <Card tone="ok" style={styles.result}>
              <Text style={text.body} testID="restore-done">
                {phase.message}
              </Text>
              {phase.settings && <Text style={text.small}>{t('backup.restoreDoneSettings')}</Text>}
            </Card>
            <Button
              title={t('backup.toTickets')}
              testID="restore-to-tickets"
              onPress={() => router.dismissTo('/tickets')}
            />
          </>
        ) : !file ? (
          <Button title={t('backup.restorePick')} testID="restore-pick" onPress={() => void pick()} />
        ) : (
          <>
            <Card>
              <Text style={text.strong} numberOfLines={2}>
                {file.name}
              </Text>
            </Card>
            {phase.kind !== 'busy' && (
              <TextButton title={t('backup.restoreOther')} onPress={() => void pick()} />
            )}
            <PasswordField
              label={t('backup.password')}
              value={password}
              onChange={setPassword}
              testID="password"
              autoComplete="current-password"
              editable={phase.kind !== 'busy'}
              onSubmit={() => void start()}
            />
            {phase.kind === 'form' && phase.error && (
              <Text style={text.warning} testID="restore-error">
                {phase.error}
              </Text>
            )}
            {phase.kind === 'busy' ? (
              <View style={styles.busy}>
                <ActivityIndicator color={colors.board} />
                <Text style={text.body}>{t('backup.restoreBusy')}</Text>
              </View>
            ) : (
              <Button
                title={t('backup.restoreStart')}
                testID="restore-start"
                disabled={!password}
                onPress={() => void start()}
              />
            )}
          </>
        )}
      </View>
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: sizes.gutter, gap: 12 },
  result: { gap: 6 },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: sizes.buttonMinHeight },
});
