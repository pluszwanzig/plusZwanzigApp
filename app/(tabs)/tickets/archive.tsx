import { daysLeft } from '@pluszwanzig/domain';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatDate } from '@/lib/format';
import { t } from '@/i18n';
import { Card, Header, routeText, SectionLabel, text } from '@/ui/components';
import { reasonBecause } from '@/ui/journey-text';
import { sizes } from '@/ui/theme';
import { useJourneySections, type JourneyListItem } from '@/usecases/journeys';

/** Screen 11: archive with redeemed and expired journeys. */
export default function Archive() {
  const router = useRouter();
  const sections = useJourneySections();
  const redeemed = sections?.redeemed ?? [];
  const expired = sections?.expired ?? [];
  const show = (id: number) => router.push({ pathname: '/tickets/[id]', params: { id: String(id) } });

  return (
    <ScrollView>
      <Header onBack={() => router.back()} title={t('archive.title')} subtitle={t('archive.subtitle')} />
      <View style={styles.body}>
        {sections && redeemed.length === 0 && expired.length === 0 && (
          <Text style={text.body}>{t('archive.empty')}</Text>
        )}
        {redeemed.length > 0 && <SectionLabel>{t('archive.sectionRedeemed')}</SectionLabel>}
        {redeemed.map((j) => (
          <Pressable key={j.id} onPress={() => show(j.id)} accessibilityRole="button">
            <RedeemedCard j={j} />
          </Pressable>
        ))}
        {expired.length > 0 && <SectionLabel>{t('archive.sectionExpired')}</SectionLabel>}
        {expired.map((j) => (
          <Pressable key={j.id} onPress={() => show(j.id)} accessibilityRole="button">
            <ExpiredCard j={j} />
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

function RedeemedCard({ j }: { j: JourneyListItem }) {
  const asBooked = j.redeemedPrevious === 'planned';
  let note: string | null = null;
  if (asBooked) note = t('archive.onTime');
  else if (j.releaseReason && j.redeemedAt) {
    const days = daysLeft(j.travelDate, j.redeemedAt);
    note =
      days > 0
        ? t('archive.redeemedLater', { reason: reasonBecause(j.releaseReason), days })
        : t('archive.redeemedSameDay', { reason: reasonBecause(j.releaseReason) });
  }
  return (
    <Card>
      <Text style={text.cardTitle}>{routeText(j.from, j.to)}</Text>
      <Text style={text.mono}>
        {[
          j.train,
          asBooked ? formatDate(j.travelDate) : t('archive.bookedFor', { date: formatDate(j.travelDate) }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      <Text style={text.usable}>
        {asBooked
          ? t('archive.traveledAsBooked')
          : t('archive.traveledOn', { date: formatDate(j.redeemedAt ?? j.travelDate) })}
      </Text>
      {note && <Text style={text.small}>{note}</Text>}
    </Card>
  );
}

function ExpiredCard({ j }: { j: JourneyListItem }) {
  const wasReleased = !!j.releaseReason;
  return (
    <Card>
      <Text style={text.cardTitle}>{routeText(j.from, j.to)}</Text>
      <Text style={text.mono}>{[j.train, formatDate(j.travelDate)].filter(Boolean).join(' · ')}</Text>
      <Text style={text.warning}>
        {t('archive.expiredOn', { date: formatDate((j.expiresAt ?? j.printedUntilTime).slice(0, 10)) })}
      </Text>
      <Text style={text.small}>{wasReleased ? t('archive.expiredNote') : t('archive.expiredPlanned')}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { padding: sizes.gutter, gap: 12 },
});
