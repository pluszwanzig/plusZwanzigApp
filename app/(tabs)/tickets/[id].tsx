import type { LocalDate } from '@pluszwanzig/domain';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatDate, formatDayMonth, formatTime, isoToLocal } from '@/lib/format';
import { t } from '@/i18n';
import {
  Button,
  Card,
  Chip,
  DateField,
  Header,
  Hint,
  Row,
  routeText,
  Sheet,
  text,
  TextButton,
} from '@/ui/components';
import { EvidenceImage } from '@/ui/evidence-image';
import { useImport } from '@/ui/import-store';
import { reasonText, statusError } from '@/ui/journey-text';
import { colors, sizes } from '@/ui/theme';
import { importTicket } from '@/usecases/import';
import {
  evidenceReminder,
  journeyActions,
  useJourneyDetail,
  type JourneyDetail,
  type StatusAction,
} from '@/usecases/journeys';

/** Screen 03: journey detail. */
export default function JourneyDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const journeyId = Number(id);
  const j = useJourneyDetail(journeyId);
  const [sheet, setSheet] = useState<'status' | 'redeem' | null>(null);
  /** Confirmation before deleting: the journey or a piece of evidence. */
  const [confirm, setConfirm] = useState<{ kind: 'journey' } | { kind: 'evidence'; id: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    journeyActions.opened(journeyId);
  }, [journeyId]);

  if (!j) return <View style={styles.screen} />;

  const run = async (action: StatusAction) => {
    const r = await journeyActions.change(journeyId, action);
    setError(r.ok ? null : statusError(r.code));
    if (r.ok) setSheet(null);
  };

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/tickets'));
  const remove = async () => {
    if (!confirm) return;
    try {
      if (confirm.kind === 'journey') {
        await journeyActions.delete(journeyId);
        setConfirm(null);
        leave();
      } else {
        await journeyActions.deleteEvidence(confirm.id);
        setConfirm(null);
      }
      setError(null);
    } catch {
      setConfirm(null);
      setError(t('detail.delete.error'));
    }
  };

  const leg = j.legs[0];
  const dep = leg?.departure ? formatTime(isoToLocal(leg.departure)) : null;
  const arr = leg?.arrival ? formatTime(isoToLocal(leg.arrival)) : null;
  const offer = [j.offer, j.travelClass ? t('detail.classShort', { n: j.travelClass }) : null]
    .filter(Boolean)
    .join(' · ');
  const usableNow = j.storedStatus === 'released';
  const canRedeem = j.storedStatus !== 'redeemed';
  const reminder = evidenceReminder(j.status, j.evidence);
  const addEvidence = () => router.push({ pathname: '/journey/[id]/evidence', params: { id } });

  return (
    <ScrollView testID="detail-screen">
      <Header onBack={leave} title={routeText(j.from, j.to)} subtitle={subtitle(j)} />
      <View style={styles.body}>
        {j.storedStatus === 'released' && j.releaseReason && j.releaseDate && (
          <Card tone="delay">
            <View style={styles.titleRow}>
              <Text style={[text.cardTitle, styles.flex]} testID="released">
                {t('detail.released')}
              </Text>
              {j.delay?.kind === 'minutes' && <Chip>{`+${j.delay.minutes}`}</Chip>}
            </View>
            <Text style={text.small}>
              {t('detail.releasedByUser', {
                reason: reasonText(j.releaseReason),
                date: formatDate(j.releaseDate),
              })}
            </Text>
            <Button
              title={t('detail.undo')}
              testID="undo-release"
              variant="secondary"
              style={styles.undo}
              onPress={() => void run({ kind: 'undoRelease' })}
            />
          </Card>
        )}
        {j.storedStatus === 'redeemed' && j.redeemedAt && (
          <Card tone="ok">
            <Text style={text.strong}>{t('detail.redeemedOn', { date: formatDate(j.redeemedAt) })}</Text>
          </Card>
        )}

        <Card>
          <Row
            label={t('detail.usableUntil')}
            value={formatDate(j.usableUntil)}
            mono
            valueColor={colors.usable}
          />
          <Row label={t('detail.printedUntil')} value={formatDate(j.printedUntil)} mono />
          <Text style={text.small}>{t('detail.deadlineSource')}</Text>
          {!usableNow && j.storedStatus === 'planned' && (
            <Text style={text.small}>{t('detail.plannedUsableHint')}</Text>
          )}
        </Card>

        <Card>
          {j.train && <Row label={t('detail.train')} value={j.train} mono />}
          <Row label={t('detail.travelDate')} value={formatDate(j.travelDate)} mono />
          {(dep || arr) && (
            <Row
              label={t('detail.planned')}
              value={[dep && t('detail.departs', { time: dep }), arr && t('detail.arrives', { time: arr })]
                .filter(Boolean)
                .join(' · ')}
              mono
            />
          )}
          {offer ? <Row label={t('detail.offer')} value={offer} /> : null}
          {j.orderNumber && <Row label={t('detail.order')} value={j.orderNumber} mono />}
        </Card>

        {reminder && (
          <Hint testID={`evidence-reminder-${reminder}`}>
            <Text style={text.strong}>{t(`detail.evidenceReminder.${reminder}.title`)}</Text>
            <Text style={text.body}>{t(`detail.evidenceReminder.${reminder}.text`)}</Text>
            <Button
              title={t('detail.addEvidence')}
              testID="evidence-reminder-add"
              variant="secondary"
              style={styles.hintAction}
              onPress={addEvidence}
            />
          </Hint>
        )}
        <View style={styles.evidence}>
          <Text style={text.strong}>{t('detail.evidenceCount', { count: j.evidence.length })}</Text>
          <TextButton title={t('detail.addEvidence')} onPress={addEvidence} style={styles.rowAction} />
        </View>
        {j.evidence.length > 0 && (
          <Card>
            {j.evidence.map((e) => {
              const at = isoToLocal(e.recordedAt);
              const kind = t(`evidence.kinds.${e.kind}`);
              const facts = [
                t('detail.evidenceTime', { date: formatDayMonth(at.slice(0, 10)), time: formatTime(at) }),
                e.cancelled ? t('detail.evidenceCancelled') : null,
                e.delayMinutes !== null ? t('detail.evidenceMinutes', { n: e.delayMinutes }) : null,
              ].filter(Boolean);
              return (
                <View key={e.id} style={styles.evidenceRow}>
                  {e.filePath && <EvidenceImage uri={e.filePath} label={kind} />}
                  <View style={styles.flex}>
                    <Text style={text.strong}>{kind}</Text>
                    <Text style={text.small}>{facts.join(' · ')}</Text>
                    {e.text ? <Text style={text.small}>{e.text}</Text> : null}
                  </View>
                  <TextButton
                    title={t('detail.removeEvidence')}
                    variant="danger"
                    onPress={() => setConfirm({ kind: 'evidence', id: e.id })}
                    style={styles.rowAction}
                  />
                </View>
              );
            })}
          </Card>
        )}

        {error && <Text style={text.warning}>{error}</Text>}
        {j.pdfUri ? (
          <Button
            title={t('detail.show')}
            testID="show-ticket"
            onPress={() => router.push({ pathname: '/control/[id]', params: { id } })}
          />
        ) : (
          <NoPdfCard />
        )}
        <View style={styles.pair}>
          <Button
            title={t('detail.redeemed')}
            variant="secondary"
            disabled={!canRedeem}
            style={styles.flex}
            onPress={() => setSheet('redeem')}
          />
          <Button
            title={t('detail.changeStatus')}
            testID="change-status"
            variant="secondary"
            style={styles.flex}
            onPress={() => setSheet('status')}
          />
        </View>
        <View style={styles.delete}>
          <TextButton
            title={t('detail.delete.journey')}
            variant="danger"
            testID="delete-journey"
            onPress={() => setConfirm({ kind: 'journey' })}
            style={styles.rowAction}
          />
        </View>
      </View>

      <Sheet
        visible={confirm !== null}
        onClose={() => setConfirm(null)}
        title={
          confirm?.kind === 'evidence' ? t('detail.delete.evidenceTitle') : t('detail.delete.journeyTitle')
        }
      >
        <Text style={text.body}>
          {confirm?.kind === 'evidence' ? t('detail.delete.evidenceText') : t('detail.delete.journeyText')}
        </Text>
        <Button
          title={t('detail.delete.confirm')}
          testID="confirm-delete"
          variant="danger"
          onPress={() => void remove()}
        />
        <Button
          title={t('common.cancel')}
          testID="cancel"
          variant="secondary"
          onPress={() => setConfirm(null)}
        />
      </Sheet>

      <Sheet visible={sheet === 'status'} onClose={() => setSheet(null)} title={t('detail.status.title')}>
        {j.storedStatus === 'planned' && journeyActions.today() < j.printedFrom && (
          <Text style={text.small}>
            {t('detail.status.releaseFrom', { date: formatDate(j.printedFrom) })}
          </Text>
        )}
        {j.storedStatus === 'planned' && (
          <Button
            title={t('detail.status.release')}
            testID="action-release"
            disabled={journeyActions.today() < j.printedFrom}
            onPress={() => {
              setSheet(null);
              router.push({ pathname: '/journey/[id]/release', params: { id } });
            }}
          />
        )}
        {j.storedStatus === 'released' && (
          <Button title={t('detail.status.undoRelease')} onPress={() => void run({ kind: 'undoRelease' })} />
        )}
        {j.storedStatus === 'redeemed' && (
          <Button title={t('detail.status.undoRedeem')} onPress={() => void run({ kind: 'undoRedeem' })} />
        )}
        {error && <Text style={text.warning}>{error}</Text>}
        <Button
          title={t('common.cancel')}
          testID="cancel"
          variant="secondary"
          onPress={() => setSheet(null)}
        />
      </Sheet>

      <RedeemSheet
        visible={sheet === 'redeem'}
        error={error}
        onClose={() => setSheet(null)}
        min={j.printedFrom}
        until={j.storedStatus === 'planned' ? j.printedUntil : j.usableUntil}
        onConfirm={(date) => void run({ kind: 'redeem', date })}
      />
    </ScrollView>
  );
}

/** Journey without PDF: no control mode, "add PDF" instead. */
function NoPdfCard() {
  const router = useRouter();
  const start = useImport((s) => s.start);
  const addPdf = async () => {
    const file = await importTicket.pickPdf();
    if (!file) return;
    void start(file);
    router.push('/import/review');
  };
  return (
    <Card tone="muted">
      <Text style={text.strong}>{t('detail.noPdf.title')}</Text>
      <Text style={text.body}>{t('detail.noPdf.text')}</Text>
      <Button title={t('detail.noPdf.add')} onPress={() => void addPdf()} />
    </Card>
  );
}

function subtitle(j: JourneyDetail): string {
  if (j.status === 'expired') return t('detail.subtitle.expired');
  if (j.status === 'redeemed') return t('detail.subtitle.redeemed');
  if (j.status === 'planned') return t('detail.subtitle.planned');
  if (j.delay?.kind === 'minutes' && j.train) {
    return t('detail.subtitle.delay', { train: j.train, minutes: j.delay.minutes });
  }
  if (j.delay?.kind === 'cancelled' && j.train) return t('detail.subtitle.cancelled', { train: j.train });
  return t('detail.subtitle.released');
}

function RedeemSheet(props: {
  visible: boolean;
  error: string | null;
  min: LocalDate;
  until: LocalDate;
  onClose: () => void;
  onConfirm: (date: LocalDate) => void;
}) {
  // Selectable: first day of validity up to the end of usability, at most today
  const today = journeyActions.today();
  const max = today < props.until ? today : props.until;
  const [value, setValue] = useState<LocalDate | null>(null);
  return (
    <Sheet visible={props.visible} onClose={props.onClose} title={t('detail.redeem.title')}>
      <View style={styles.dateRow}>
        <Text style={text.strong}>{t('detail.redeem.date')}</Text>
        <DateField
          value={value ?? max}
          onChange={setValue}
          min={props.min}
          max={max}
          label={t('detail.redeem.date')}
        />
      </View>
      {props.error && <Text style={text.warning}>{props.error}</Text>}
      <Button title={t('detail.redeem.confirm')} onPress={() => props.onConfirm(value ?? max)} />
      <Button title={t('common.cancel')} testID="cancel" variant="secondary" onPress={props.onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  evidenceRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  delete: { alignItems: 'center', marginTop: 8 },
  rowAction: { alignSelf: 'center' },
  screen: { flex: 1, backgroundColor: colors.background },
  body: { padding: sizes.gutter, gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  undo: { alignSelf: 'flex-start', marginTop: 6 },
  hintAction: { alignSelf: 'flex-start', marginTop: 6 },
  evidence: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pair: { flexDirection: 'row', gap: 12 },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
});
