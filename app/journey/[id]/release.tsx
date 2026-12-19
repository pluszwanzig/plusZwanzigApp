import { type ReleaseReason } from '@pluszwanzig/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { t } from '@/i18n';
import { statusError } from '@/ui/journey-text';
import { Button, DateField, Header, SectionLabel, text, TextButton, useBottomPadding } from '@/ui/components';
import { ReasonPicker } from '@/ui/reason-picker';
import { colors, sizes } from '@/ui/theme';
import { journeyActions, useJourneyDetail } from '@/usecases/journeys';

/** Screen 06: lift the train binding. */
export default function Release() {
  const bottomPadding = useBottomPadding();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const journeyId = Number(id);
  const j = useJourneyDetail(journeyId);
  const [reason, setReason] = useState<ReleaseReason>('delay20');
  const [date, setDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!j) return <View style={styles.screen} />;

  // Suggestion: today while the printed validity lasts, otherwise its last day
  const today = journeyActions.today();
  const latest = today <= j.printedUntil ? today : j.printedUntil;
  const value = date ?? latest;

  const submit = async () => {
    const r = await journeyActions.change(journeyId, { kind: 'release', reason, date: value });
    if (!r.ok) return setError(statusError(r.code));
    router.back();
  };

  return (
    <ScrollView contentContainerStyle={bottomPadding} keyboardShouldPersistTaps="handled">
      <Header onBack={() => router.back()} title={t('release.title')} subtitle={t('release.subtitle')} />
      <View style={styles.body}>
        <SectionLabel>{t('release.reasonLabel')}</SectionLabel>
        <ReasonPicker value={reason} onChange={setReason} />
        <View style={styles.dateRow}>
          <Text style={text.strong}>{t('release.dateLabel')}</Text>
          <DateField
            value={value}
            onChange={setDate}
            min={j.printedFrom}
            max={latest}
            label={t('release.dateLabel')}
          />
        </View>
        <TextButton
          title={t('release.attachEvidence')}
          onPress={() => router.push({ pathname: '/journey/[id]/evidence', params: { id } })}
        />
        {error && <Text style={text.warning}>{error}</Text>}
        <Button title={t('release.submit')} testID="release-submit" onPress={() => void submit()} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { padding: sizes.gutter, gap: 12 },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
});
