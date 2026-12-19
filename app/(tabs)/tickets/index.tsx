import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatDate, formatTime } from '@/lib/format';
import { t } from '@/i18n';
import {
  Button,
  Card,
  Chip,
  Header,
  NavRow,
  routeText,
  SectionLabel,
  text,
  TextButton,
} from '@/ui/components';
import { delayLine, statusError } from '@/ui/journey-text';
import { sizes } from '@/ui/theme';
import { journeyActions, useJourneySections, type JourneyListItem } from '@/usecases/journeys';

/** Screen 02: ticket list. */
export default function TicketList() {
  const router = useRouter();
  const sections = useJourneySections();
  const open = sections?.open ?? [];
  const due = sections?.due ?? [];
  const planned = sections?.planned ?? [];
  const owed = t('list.owed', { count: open.length });
  const show = (id: number) => router.push({ pathname: '/tickets/[id]', params: { id: String(id) } });
  const lift = (id: number) => router.push({ pathname: '/journey/[id]/release', params: { id: String(id) } });

  return (
    <ScrollView testID="tickets-screen">
      <Header badge title={t('list.title')} subtitle={owed} onHelp={() => router.push('/help')} />
      <View style={styles.body}>
        {sections && open.length === 0 && due.length === 0 && planned.length === 0 && (
          <Text style={text.body}>{t('list.empty')}</Text>
        )}
        {due.length > 0 && <SectionLabel>{t('list.sectionDue')}</SectionLabel>}
        {due.map((j) => (
          <DueCard key={j.id} j={j} onPress={() => show(j.id)} onLifted={() => lift(j.id)} />
        ))}
        {open.length > 0 && <SectionLabel>{t('list.sectionOpen')}</SectionLabel>}
        {open.map((j) => (
          <OpenCard key={j.id} j={j} onPress={() => show(j.id)} />
        ))}
        {planned.length > 0 && <SectionLabel>{t('list.sectionPlanned')}</SectionLabel>}
        {planned.map((j) => (
          <PlannedCard key={j.id} j={j} onPress={() => show(j.id)} onLifted={() => lift(j.id)} />
        ))}
        <View style={styles.actions}>
          <Button title={t('list.addTicket')} testID="add-ticket" onPress={() => router.push('/import')} />
          <NavRow title={t('list.archiveLink')} onPress={() => router.push('/tickets/archive')} />
        </View>
      </View>
    </ScrollView>
  );
}

function OpenCard({ j, onPress }: { j: JourneyListItem; onPress: () => void }) {
  const chip = j.soon
    ? t('list.days', { count: j.daysLeft ?? 0 })
    : j.delay?.kind === 'minutes'
      ? `+${j.delay.minutes}`
      : j.delay
        ? t('list.lineCancelled')
        : null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      <Card tone={j.soon ? 'delay' : 'normal'}>
        <View style={styles.titleRow}>
          <Text style={[text.cardTitle, styles.flex]}>{routeText(j.from, j.to)}</Text>
          {chip && <Chip>{chip}</Chip>}
        </View>
        <Text style={text.mono}>
          {[j.train, formatDate(j.travelDate), delayLine(j)].filter(Boolean).join(' · ')}
        </Text>
        <Text style={j.soon ? text.warning : text.usable}>
          {t(j.soon ? 'list.usableUntilSoon' : 'list.usableUntil', { date: formatDate(j.usableUntil) })}
        </Text>
        <Text style={text.small}>
          {t(j.printedPassed ? 'list.printedExpired' : 'list.printedUntil', {
            date: formatDate(j.printedUntil),
          })}
        </Text>
        {!j.hasPdf && <Text style={text.small}>{t('list.noPdfLine')}</Text>}
      </Card>
    </Pressable>
  );
}

/** Saved just in case, day of travel still ahead: muted; lifting only once the printed validity has begun. */
function PlannedCard({
  j,
  onPress,
  onLifted,
}: {
  j: JourneyListItem;
  onPress: () => void;
  onLifted: () => void;
}) {
  const tail = j.departure ? t('detail.departs', { time: formatTime(j.departure) }) : null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      <Card tone="muted">
        <View style={styles.titleRow}>
          <Text style={[text.cardTitle, styles.flex]}>{routeText(j.from, j.to)}</Text>
          <Chip tone="neutral">{t('list.onTimeQuestion')}</Chip>
        </View>
        <Text style={text.mono}>{[j.train, formatDate(j.travelDate), tail].filter(Boolean).join(' · ')}</Text>
        <Text style={text.small}>{t('list.printedUntil', { date: formatDate(j.printedUntil) })}</Text>
        {!j.hasPdf && <Text style={text.small}>{t('list.noPdfLine')}</Text>}
        {journeyActions.today() >= j.printedFrom && (
          <TextButton title={t('list.liftAction')} onPress={onLifted} />
        )}
      </Card>
    </Pressable>
  );
}

/**
 * Saved just in case and the day of travel has come: ask. "Yes" leads to reason and date,
 * "no, travelled" marks the journey as used on its day of travel (undo in the detail screen).
 */
function DueCard({
  j,
  onPress,
  onLifted,
}: {
  j: JourneyListItem;
  onPress: () => void;
  onLifted: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const tail = j.departure ? t('detail.departs', { time: formatTime(j.departure) }) : null;
  const travelled = async () => {
    const r = await journeyActions.change(j.id, { kind: 'redeem', date: j.travelDate });
    if (!r.ok) setError(statusError(r.code));
  };
  return (
    <Pressable onPress={onPress} accessibilityRole="button" testID="due-card">
      <Card tone="delay">
        <Text style={text.cardTitle}>{routeText(j.from, j.to)}</Text>
        <Text style={text.mono}>{[j.train, formatDate(j.travelDate), tail].filter(Boolean).join(' · ')}</Text>
        <Text style={text.strong}>{t('list.dueQuestion')}</Text>
        <View style={styles.pair}>
          <Button title={t('list.dueYes')} testID="due-yes" onPress={onLifted} style={styles.flex} />
          <Button
            title={t('list.dueNo')}
            testID="due-no"
            variant="secondary"
            onPress={() => void travelled()}
            style={styles.flex}
          />
        </View>
        {error && <Text style={text.warning}>{error}</Text>}
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { padding: sizes.gutter, gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  actions: { gap: 12, marginTop: 8 },
  pair: { flexDirection: 'row', gap: 12, marginTop: 6 },
});
