import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { t } from '@/i18n';
import { Card, Chip, ComingSoon, Header, Hint, text, useBottomPadding } from '@/ui/components';
import { useImport } from '@/ui/import-store';
import { sizes } from '@/ui/theme';
import { importTicket } from '@/usecases/import';

/** Screen 08: where does the ticket come from? PDF or manual entry. */
export default function ImportSource() {
  const bottomPadding = useBottomPadding();
  const router = useRouter();
  const start = useImport((s) => s.start);
  const startManual = useImport((s) => s.startManual);

  const pick = async () => {
    const file = await importTicket.pickPdf();
    if (!file) return;
    void start(file);
    router.push('/import/review');
  };
  const manual = () => {
    startManual();
    router.push('/import/review');
  };

  return (
    <ScrollView contentContainerStyle={bottomPadding}>
      <Header onBack={() => router.back()} title={t('import.title')} subtitle={t('import.subtitle')} />
      <View style={styles.body}>
        <Source
          title={t('import.pdf.title')}
          badge={t('import.pdf.badge')}
          ok
          text={t('import.pdf.text')}
          onPress={() => void pick()}
          testID="import-pdf"
        />
        <Source
          title={t('import.manual.title')}
          badge={t('import.manual.badge')}
          text={t('import.manual.text')}
          onPress={manual}
          testID="import-manual"
        />
        <Hint>
          <Text style={text.body}>
            <Text style={text.strong}>{t('import.shareHintLead')}</Text> {t('import.shareHint')}
          </Text>
        </Hint>
      </View>
    </ScrollView>
  );
}

function Source(props: {
  title: string;
  badge: string;
  text: string;
  ok?: boolean;
  onPress?: () => void;
  testID?: string;
}) {
  const disabled = !props.onPress;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={disabled}
      testID={props.testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Card style={disabled && styles.disabled}>
        <View style={styles.titleRow}>
          <Text style={[text.cardTitle, styles.flex]}>{props.title}</Text>
          <Chip tone={props.ok ? 'ok' : 'neutral'}>{props.badge.toUpperCase()}</Chip>
        </View>
        <Text style={[text.body, styles.secondary]}>{props.text}</Text>
        {disabled && <ComingSoon />}
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { padding: sizes.gutter, gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  secondary: { color: '#3A4868' },
  disabled: { opacity: 0.55 },
});
