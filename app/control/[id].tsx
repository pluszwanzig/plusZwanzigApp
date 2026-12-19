import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PdfPageView } from '../../modules/native-tools';
import { formatDate, formatDayMonth, formatTime, isoToLocal } from '@/lib/format';
import { t, tGerman } from '@/i18n';
import { Card, Hint, Row, text } from '@/ui/components';
import { EvidenceImage } from '@/ui/evidence-image';
import { expectedArrival, reasonFactual } from '@/ui/journey-text';
import { colors, fonts, fontSizes, labelLetterSpacing, sizes, weights } from '@/ui/theme';
import { useControlMode } from '@/usecases/control';
import { useJourneyDetail, type JourneyDetail } from '@/usecases/journeys';

/**
 * Screens 04 and 05: control mode. Page 1 is the unmodified original PDF; nothing is drawn over it.
 * The control bar sits above the PDF area, the hint below it.
 */
export default function ControlMode() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const j = useJourneyDetail(Number(id));
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const [page, setPage] = useState(0);
  useControlMode();

  if (!j || !j.pdfUri) return <View style={styles.screen} />;
  const withProof = j.storedStatus === 'released' && !!j.releaseReason;
  const go = (p: number) => pager.current?.scrollTo({ x: p * width, animated: true });
  const close = () => router.back();
  const card = j.discount ? /^BC\s?(\d+)/.exec(j.discount)?.[1] : undefined;

  return (
    <View style={styles.screen}>
      <StatusBar hidden />
      <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
        {page === 0 ? (
          <BarButton label={`✕ ${t('common.close')}`} onPress={close} testID="control-close" />
        ) : (
          <BarButton label={`‹ ${t('control.proof.ticketLink')}`} onPress={() => go(0)} accent />
        )}
        <Text style={styles.barTitle} testID="control-header">
          {withProof
            ? (page === 0 ? t('control.ticketHeader') : tGerman('control.proof.header')).toUpperCase()
            : t('control.ticketOnlyHeader').toUpperCase()}
        </Text>
        {withProof && page === 0 ? (
          <BarButton
            label={`${t('control.proofLink')} ›`}
            onPress={() => go(1)}
            accent
            alignEnd
            testID="control-proof"
          />
        ) : page === 1 ? (
          <BarButton label={`✕ ${t('common.close')}`} onPress={close} alignEnd testID="control-close" />
        ) : (
          <View style={styles.barSide} />
        )}
      </View>

      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        scrollEnabled={withProof}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
      >
        <View style={{ width }}>
          <PdfPageView source={j.pdfUri} style={styles.pdf} />
          <Hint style={[styles.bring, { marginBottom: insets.bottom + 12 }]}>
            <Text style={text.strong}>{card ? t('control.bring', { card }) : t('control.bringNoCard')}</Text>
            <Text style={text.small}>{t('control.brightness')}</Text>
          </Hint>
        </View>
        {withProof && (
          <ScrollView
            style={{ width }}
            contentContainerStyle={[styles.proof, { paddingBottom: insets.bottom + 24 }]}
          >
            <Proof j={j} />
          </ScrollView>
        )}
      </ScrollView>
    </View>
  );
}

function BarButton(props: {
  label: string;
  onPress: () => void;
  accent?: boolean;
  alignEnd?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      testID={props.testID}
      hitSlop={8}
      style={[styles.barSide, props.alignEnd && styles.alignEnd]}
    >
      <Text style={[styles.barButton, props.accent && styles.barAccent, props.alignEnd && styles.textEnd]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

/** Proof page: factual and always in German, because Deutsche Bahn staff read it. */
function Proof({ j }: { j: JourneyDetail }) {
  const last = j.legs[j.legs.length - 1];
  const arrival = last?.arrival ?? null;
  const minutes = j.delay?.kind === 'minutes' ? j.delay.minutes : null;
  return (
    <>
      <Text style={styles.proofTitle}>
        {tGerman('control.proof.title', { date: formatDate(j.releaseDate!, 'de') })}
      </Text>
      <Text style={text.small}>{tGerman('control.proof.disclaimer')}</Text>
      <Card>
        {j.train && <Row label={tGerman('control.proof.bookedTrain')} value={j.train} mono />}
        {arrival && (
          <Row
            label={tGerman('control.proof.plannedArrival')}
            value={`${formatTime(isoToLocal(arrival))} ${j.to}`}
            mono
          />
        )}
        {arrival && minutes !== null && (
          <Row
            label={tGerman('control.proof.expectedArrival')}
            value={`${formatTime(expectedArrival(arrival, minutes))} · +${minutes} min`}
            mono
            valueColor={colors.warning}
          />
        )}
        {j.delay?.kind === 'cancelled' && (
          <Row
            label={tGerman('control.proof.expectedArrival')}
            value={tGerman('list.lineCancelled')}
            valueColor={colors.warning}
          />
        )}
        <Row label={tGerman('control.proof.reason')} value={reasonFactual(j.releaseReason!)} />
      </Card>
      {j.delayRuleQuote && (
        <Card tone="muted">
          <Text style={[text.small, styles.quoteLabel]}>{tGerman('control.proof.quoteLabel')}</Text>
          <Text style={styles.quote}>„{j.delayRuleQuote}“</Text>
        </Card>
      )}
      {j.evidence.length > 0 && (
        <Card>
          <Text style={text.strong}>{tGerman('control.proof.evidence')}</Text>
          {j.evidence.map((e) => {
            const t = isoToLocal(e.recordedAt);
            const kind = tGerman(`control.proof.evidenceKinds.${e.kind}`);
            return (
              <View key={e.id} style={styles.evidenceRow}>
                {e.filePath && <EvidenceImage uri={e.filePath} label={kind} />}
                <View style={styles.evidenceText}>
                  <Row
                    label={kind}
                    value={`${formatDayMonth(t.slice(0, 10), 'de')} · ${formatTime(t)} Uhr`}
                    mono
                  />
                </View>
              </View>
            );
          })}
        </Card>
      )}
      <Card>
        <Row
          label={tGerman('control.proof.printedValidUntil')}
          value={formatDate(j.printedUntil, 'de')}
          mono
        />
        <Row
          label={tGerman('control.proof.usableUntil')}
          value={formatDate(j.usableUntil, 'de')}
          mono
          valueColor={colors.usable}
        />
        <Text style={text.small}>{tGerman('control.proof.deadlineSource')}</Text>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  evidenceRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  evidenceText: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.controlBackground },
  bar: {
    backgroundColor: colors.board,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  barSide: { width: 110, minHeight: sizes.touchMin, justifyContent: 'center' },
  alignEnd: { alignItems: 'flex-end' },
  barTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.mono,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    letterSpacing: labelLetterSpacing,
    color: colors.onBoard,
  },
  barButton: {
    fontFamily: fonts.sans,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.onBoard,
  },
  barAccent: { color: colors.delay },
  textEnd: { textAlign: 'right' },
  pdf: { flex: 1, margin: 12, borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: '#FFFFFF' },
  bring: { marginHorizontal: 12 },
  proof: { padding: sizes.gutter, gap: 12 },
  proofTitle: {
    fontFamily: fonts.sans,
    fontWeight: weights.bold,
    fontSize: fontSizes.title,
    color: colors.text,
  },
  quoteLabel: { fontWeight: weights.semibold },
  quote: { fontFamily: fonts.sans, fontStyle: 'italic', fontSize: 16, color: colors.text, lineHeight: 24 },
});
