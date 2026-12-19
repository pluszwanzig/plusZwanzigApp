import { addDays, dateOf, type LocalDate, type LocalDateTime } from '@pluszwanzig/domain';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { formatAmount, formatDate, formatDayMonth, formatPrice, formatTime, parsePrice } from '@/lib/format';
import { t } from '@/i18n';
import {
  Button,
  Card,
  DateField,
  DateTimeField,
  FormScrollView,
  Header,
  Hint,
  Row,
  SectionLabel,
  TimeField,
  text,
  TextButton,
  useBottomPadding,
} from '@/ui/components';
import { useImport } from '@/ui/import-store';
import { Choice, ReasonPicker } from '@/ui/reason-picker';
import { colors, fonts, fontSizes, radii, sizes } from '@/ui/theme';
import {
  addLeg,
  asksForRelease,
  editField,
  editLeg,
  editStation,
  importKind,
  importTicket,
  missingFields,
  releaseDateRange,
  removeLeg,
  type ReleaseAnswer,
  type ReviewForm,
  type ReviewState,
} from '@/usecases/import';

const fieldName = (k: string): string => t(`review.fields.${k}` as 'review.fields.from');

/** Screen 09: is this correct? With an editable form ("correct fields"). */
export default function Review() {
  const bottomPadding = useBottomPadding();
  const router = useRouter();
  const { phase, pending, form, answer, error, setForm, setAnswer, save, cancel } = useImport();
  const [editChoice, setEditing] = useState<boolean | null>(null);

  // Leaving via system gesture or back button: cancel the import and delete the cached copy.
  // After saving, the store is already "idle"; then there is nothing to do.
  useEffect(
    () => () => {
      if (useImport.getState().phase !== 'saving') useImport.getState().cancel();
    },
    [],
  );
  const review = pending?.review;
  const kind = pending ? importKind(pending) : 'pdf';
  // Unknown layout and manual entry: form open right away until the user closes it.
  const editing = editChoice ?? (review ? !review.layoutKnown || kind === 'manual' : false);

  const back = () => {
    cancel();
    router.back();
  };
  /**
   * Close the whole import stack (even if, via the share menu, it consists of this screen only),
   * go back to the ticket list and from there to the journey. That way "back" in the detail leads to the list.
   */
  const toJourney = (id: number) => {
    router.dismissTo('/tickets');
    router.push({ pathname: '/tickets/[id]', params: { id: String(id) } });
  };

  if (phase === 'reading' || phase === 'idle' || !review || !form || !pending) {
    return (
      <View style={styles.screen}>
        <Header onBack={back} title={t('review.title')} subtitle={t('review.subtitle')} />
        <View style={styles.center}>
          {phase === 'error' ? (
            <Text style={text.body}>{error}</Text>
          ) : (
            <>
              <ActivityIndicator color={colors.board} />
              <Text style={text.small}>{t('import.reading')}</Text>
            </>
          )}
        </View>
      </View>
    );
  }

  const missing = missingFields(form);
  const dup = pending.duplicate;
  // Only a PDF can complete an existing booking; any other duplicate blocks the save.
  const blocked = !!dup && (dup.hasPdf || kind !== 'pdf');
  const subtitle = kind === 'manual' ? t('review.manualSubtitle') : t('review.subtitle');
  // "Train binding lifted?" only for a new journey from its day of travel on; an attached PDF keeps the status.
  const today = importTicket.today();
  const asks = !dup && asksForRelease(form, today);
  const onSave = async () => {
    const outcome = await save();
    if (outcome) toJourney(outcome.journeyId);
  };

  return (
    <FormScrollView contentContainerStyle={bottomPadding} testID="review-screen">
      <Header onBack={back} title={t('review.title')} subtitle={subtitle} />
      <View style={styles.body}>
        {!review.layoutKnown && (
          <Hint>
            <Text style={text.strong}>{t('review.layoutUnknown')}</Text>
            <Text style={text.body}>{t('review.layoutUnknownText')}</Text>
          </Hint>
        )}
        {dup && (
          <Hint>
            <Text style={text.strong}>{t('review.duplicate')}</Text>
            <Text style={text.body}>
              {t(blocked ? 'review.duplicateText' : 'review.duplicateAttachText', {
                order: form.orderNumber,
              })}
            </Text>
            {blocked && (
              <TextButton
                title={t('review.toExisting')}
                onPress={() => {
                  cancel();
                  toJourney(dup.journeyId);
                }}
              />
            )}
          </Hint>
        )}

        {editing ? <EditForm form={form} onChange={setForm} /> : <Summary form={form} />}

        <StationCards review={review} form={form} onChange={setForm} />
        {kind !== 'manual' && <ConsistencyCard review={review} hasBarcode={!!pending.barcodeRaw} />}

        {!blocked && (
          <TextButton
            title={editing ? t('common.done') : t('review.correct')}
            onPress={() => setEditing(!editing)}
          />
        )}
        {asks && <ReleaseQuestion form={form} today={today} answer={answer} onChange={setAnswer} />}
        {!dup && form.travelDate && !asks && (
          <Hint testID="release-later">
            <Text style={text.strong}>{t('review.release.laterTitle')}</Text>
            <Text style={text.body}>{t('review.release.later')}</Text>
          </Hint>
        )}
        {missing.length > 0 && (
          <Text style={text.warning}>
            {t('review.missingFields', {
              fields: [...new Set(missing)].map((k) => fieldName(k)).join(', '),
            })}
          </Text>
        )}
        {error && <Text style={text.warning}>{error}</Text>}
        {blocked ? (
          <Button title={t('common.cancel')} testID="cancel" variant="secondary" onPress={back} />
        ) : (
          <Button
            title={t('review.save')}
            testID="review-save"
            onPress={onSave}
            disabled={missing.length > 0 || (asks && !answer) || phase === 'saving'}
          />
        )}
      </View>
    </FormScrollView>
  );
}

/**
 * "Train binding lifted?" when adding a ticket from its day of travel on. "Yes" asks for reason, date and
 * delay right here, so adding stays one step; "no" saves it just in case.
 */
function ReleaseQuestion(props: {
  form: ReviewForm;
  today: LocalDate;
  answer: ReleaseAnswer | null;
  onChange: (a: ReleaseAnswer) => void;
}) {
  const { form, today, answer, onChange } = props;
  const router = useRouter();
  const range = releaseDateRange(form, today);
  const [minutes, setMinutes] = useState(
    answer?.lifted && answer.delayMinutes !== null ? String(answer.delayMinutes) : '',
  );
  const printedOver = !!form.validUntil && dateOf(form.validUntil) < today;
  const yes = (patch: Partial<Extract<ReleaseAnswer, { lifted: true }>> = {}) =>
    onChange({
      lifted: true,
      reason: 'delay20',
      date: range?.suggested ?? today,
      delayMinutes: null,
      ...(answer?.lifted ? answer : {}),
      ...patch,
    });
  return (
    <>
      <SectionLabel>{t('review.release.question')}</SectionLabel>
      <TextButton
        title={t('review.release.help')}
        testID="release-help"
        onPress={() => router.push({ pathname: '/help', params: { q: 'db.when' } })}
        style={styles.helpLink}
      />
      <Choice
        selected={answer?.lifted === true}
        onPress={() => yes()}
        title={t('review.release.yes')}
        text={t('review.release.yesText')}
        testID="release-yes"
      />
      <Choice
        selected={answer?.lifted === false}
        onPress={() => onChange({ lifted: false })}
        title={t('review.release.no')}
        testID="release-no"
      />
      {answer?.lifted === false && (
        <Hint>
          <Text style={text.strong}>{t('review.release.noTitle')}</Text>
          <Text style={text.body}>
            {printedOver ? t('review.release.noTextPast') : t('review.release.noText')}
          </Text>
        </Hint>
      )}
      {answer?.lifted && (
        <>
          <SectionLabel>{t('release.reasonLabel')}</SectionLabel>
          <ReasonPicker value={answer.reason} onChange={(reason) => yes({ reason })} />
          <View style={styles.answerRow}>
            <Text style={text.strong}>{t('release.dateLabel')}</Text>
            <DateField
              value={answer.date}
              onChange={(date) => yes({ date })}
              min={range?.min}
              max={range?.max}
              label={t('release.dateLabel')}
            />
          </View>
          {answer.reason !== 'cancelled' && (
            <View style={styles.answerRow}>
              <Text style={[text.strong, styles.flex]}>{t('review.release.delay')}</Text>
              <TextInput
                value={minutes}
                onChangeText={(v) => {
                  const digits = v.replace(/[^0-9]/g, '').slice(0, 4);
                  setMinutes(digits);
                  yes({ delayMinutes: digits ? Number(digits) : null });
                }}
                keyboardType="number-pad"
                placeholder={t('review.release.delayPlaceholder')}
                placeholderTextColor="#8A94A8"
                accessibilityLabel={t('review.release.delay')}
                testID="release-delay"
                style={[styles.input, styles.inputMono, styles.delayInput]}
              />
            </View>
          )}
          <Text style={text.body}>{t('review.release.evidenceTip')}</Text>
        </>
      )}
    </>
  );
}

function discountLabel(d: string): string {
  const m = /^BC(\d+)/.exec(d);
  return m ? t('review.bahncard', { n: m[1]! }) : d;
}

function Summary({ form }: { form: ReviewForm }) {
  const leg = form.legs[0];
  const train = leg ? `${leg.category} ${leg.number}` : '';
  const dep = leg?.departureTime ? ` · ${t('detail.departs', { time: formatTime(leg.departureTime) })}` : '';
  const offer = [form.offer, form.travelClass ? t('detail.classShort', { n: form.travelClass }) : '']
    .filter(Boolean)
    .join(' · ');
  const validity =
    form.validFrom && form.validUntil
      ? t('review.validityRange', {
          from: formatDayMonth(form.validFrom.slice(0, 10)),
          until: formatDate(form.validUntil.slice(0, 10)),
        })
      : '–';
  return (
    <>
      <Card>
        <Row label={t('review.from')} value={form.from || '–'} />
        <Row label={t('review.to')} value={form.to || '–'} />
        <Row
          label={t('review.travelDate')}
          value={form.travelDate ? formatDate(form.travelDate) : '–'}
          mono
        />
        {leg && <Row label={t('review.train')} value={`${train}${dep}`} mono />}
        {leg && (
          <Row label={t('review.trainBound')} value={leg.trainBound ? t('common.yes') : t('common.no')} />
        )}
      </Card>
      <Card>
        {offer ? <Row label={t('review.offer')} value={offer} /> : null}
        {form.discount ? <Row label={t('review.discount')} value={discountLabel(form.discount)} /> : null}
        {form.totalPriceCents !== null && (
          <Row label={t('review.price')} value={formatPrice(form.totalPriceCents)} mono />
        )}
        {form.orderNumber ? <Row label={t('review.order')} value={form.orderNumber} mono /> : null}
        <Row label={t('review.printedValidity')} value={validity} mono />
      </Card>
    </>
  );
}

function StationCards({
  review,
  form,
  onChange,
}: {
  review: ReviewState;
  form: ReviewForm;
  onChange: (f: ReviewForm) => void;
}) {
  const cards = (['from', 'to'] as const).map((which) => {
    const m = review.stations[which];
    const name = form[which];
    if (!name || name !== (which === 'from' ? review.form.from : review.form.to)) return null;
    if (m.kind === 'ambiguous') {
      return (
        <Hint key={which}>
          <Text style={text.strong}>{t('review.stationAmbiguous')}</Text>
          <Text style={text.body}>
            {t('review.stationAmbiguousText', { name, count: m.candidates.length })}
          </Text>
          {m.candidates.map((c) => {
            const chosen = form[which === 'from' ? 'fromEva' : 'toEva'] === c.eva;
            return (
              <Pressable
                key={c.eva}
                onPress={() => onChange(editStation(form, which, c.name, c.eva))}
                style={styles.choice}
              >
                <Text style={chosen ? text.info : text.body}>
                  {chosen ? '● ' : '○ '}
                  {c.name} <Text style={text.small}>({c.eva})</Text>
                </Text>
              </Pressable>
            );
          })}
        </Hint>
      );
    }
    if (m.kind === 'none') {
      return (
        <Hint key={which}>
          <Text style={text.strong}>{t('review.stationNotFound')}</Text>
          <Text style={text.body}>{t('review.stationNotFoundText', { name })}</Text>
        </Hint>
      );
    }
    return null;
  });
  const problems = cards.filter(Boolean);
  return problems.length ? <>{problems}</> : null;
}

function ConsistencyCard({ review, hasBarcode }: { review: ReviewState; hasBarcode: boolean }) {
  if (review.conflicts.length > 0) {
    return (
      <Hint>
        <Text style={text.strong}>{t('review.conflict')}</Text>
        <Text style={text.body}>
          {t('review.conflictText', {
            fields: review.conflicts.map((k) => fieldName(k.replace(/^legs\.\d+\./, ''))).join(', '),
          })}
        </Text>
      </Hint>
    );
  }
  if (!hasBarcode) {
    return (
      <Card tone="muted">
        <Text style={text.strong}>{t('review.noBarcode')}</Text>
        <Text style={text.body}>{t('review.noBarcodeText')}</Text>
      </Card>
    );
  }
  if (!review.layoutKnown) return null;
  return (
    <Card tone="ok">
      <Text style={text.strong}>{t('review.consistent')}</Text>
      <Text style={text.body}>{t('review.consistentText')}</Text>
    </Card>
  );
}

/**
 * Input field: valid input goes into the form immediately, even if the field is never left
 * (keyboard only dismissed). While typing, the typed text stays as is; afterwards the field
 * shows the committed value.
 */
function Field(props: {
  label: string;
  initial: string;
  placeholder?: string;
  mono?: boolean;
  parse?: (s: string) => boolean;
  onCommit: (s: string) => void;
  /**
   * Order number, ticket code: no autocorrect, no autofill, and the "visible password" keyboard type,
   * which keeps common keyboards (e.g. Gboard) from learning the value. React Native has no direct
   * switch for Android's IME_FLAG_NO_PERSONALIZED_LEARNING.
   */
  sensitive?: boolean;
  testID?: string;
}) {
  const [value, setValue] = useState(props.initial);
  const [bad, setBad] = useState(false);
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(props.initial);
  if (!focused && shown !== props.initial) {
    // Value was committed or changed from outside (e.g. station picked): show it
    setShown(props.initial);
    setValue(props.initial);
  }
  const ok = (v: string) => (props.parse ? props.parse(v) : true);
  return (
    <View style={styles.field}>
      <Text style={text.small}>{props.label}</Text>
      <TextInput
        value={value}
        onFocus={() => setFocused(true)}
        onChangeText={(v) => {
          setValue(v);
          if (ok(v)) props.onCommit(v);
        }}
        onEndEditing={() => {
          setFocused(false);
          setBad(!ok(value));
        }}
        placeholder={props.placeholder}
        placeholderTextColor="#8A94A8"
        testID={props.testID}
        {...(props.sensitive
          ? {
              autoCorrect: false,
              autoComplete: 'off' as const,
              importantForAutofill: 'no' as const,
              keyboardType: 'visible-password' as const,
            }
          : {})}
        style={[styles.input, props.mono && styles.inputMono, bad && styles.inputBad]}
      />
    </View>
  );
}

function Labeled(props: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={text.small}>{props.label}</Text>
      {props.children}
    </View>
  );
}

const TRAIN = /^\s*([A-Za-z]{1,5})\s?(\d{1,6})\s*$/;

/** Arrival on the travel date; if it is before the departure, it is the next day. */
function arrivalOn(travelDate: LocalDate | null, departure: LocalDateTime | null, hhmm: string) {
  const day = departure?.slice(0, 10) ?? travelDate;
  if (!day) return null;
  return departure && hhmm < departure.slice(11, 16) ? `${addDays(day, 1)}T${hhmm}` : `${day}T${hhmm}`;
}

function EditForm({ form, onChange }: { form: ReviewForm; onChange: (f: ReviewForm) => void }) {
  const timeOn = (hhmm: string) => (form.travelDate ? `${form.travelDate}T${hhmm}` : null);
  return (
    <Card>
      <Field
        label={fieldName('from')}
        testID="field-from"
        initial={form.from}
        onCommit={(v) => onChange(editStation(form, 'from', v.trim()))}
      />
      <Field
        label={fieldName('to')}
        testID="field-to"
        initial={form.to}
        onCommit={(v) => onChange(editStation(form, 'to', v.trim()))}
      />
      <Labeled label={fieldName('travelDate')}>
        <DateField
          compact
          label={fieldName('travelDate')}
          testID="field-travelDate"
          value={form.travelDate}
          onChange={(d) => onChange(editField(form, 'travelDate', d))}
        />
      </Labeled>
      {form.legs.map((leg, i) => (
        <View key={`${i}/${form.legs.length}`} style={styles.leg}>
          {form.legs.length > 1 && <Text style={text.strong}>{t('review.legTitle', { n: i + 1 })}</Text>}
          <Field
            label={fieldName('train')}
            initial={`${leg.category} ${leg.number}`.trim()}
            placeholder={t('review.placeholders.train')}
            mono
            parse={(v) => TRAIN.test(v)}
            onCommit={(v) => {
              const m = TRAIN.exec(v)!;
              onChange(editLeg(editLeg(form, i, 'category', m[1]!.toUpperCase()), i, 'number', m[2]!));
            }}
          />
          <Labeled label={fieldName('departure')}>
            <TimeField
              compact
              label={fieldName('departure')}
              value={leg.departureTime ? formatTime(leg.departureTime) : null}
              onChange={(t) => onChange(editLeg(form, i, 'departureTime', timeOn(t)))}
            />
          </Labeled>
          <Labeled label={fieldName('arrival')}>
            <TimeField
              compact
              label={fieldName('arrival')}
              value={leg.arrivalTime ? formatTime(leg.arrivalTime) : null}
              onChange={(t) =>
                onChange(editLeg(form, i, 'arrivalTime', arrivalOn(form.travelDate, leg.departureTime, t)))
              }
            />
          </Labeled>
          <View style={styles.switchRow}>
            <Text style={text.body}>{t('review.trainBound')}</Text>
            <Switch
              value={leg.trainBound}
              onValueChange={(v) => onChange(editLeg(form, i, 'trainBound', v))}
              trackColor={{ true: colors.board, false: colors.cardBorder }}
            />
          </View>
          <TextButton
            title={t('review.removeLeg')}
            variant="danger"
            onPress={() => onChange(removeLeg(form, i))}
          />
        </View>
      ))}
      {form.travelDate ? (
        <TextButton title={t('review.addLeg')} onPress={() => onChange(addLeg(form))} />
      ) : (
        <Text style={text.small}>{t('review.addLegNeedsDate')}</Text>
      )}
      <Field
        label={fieldName('offer')}
        initial={form.offer}
        onCommit={(v) => onChange(editField(form, 'offer', v.trim()))}
      />
      <Field
        label={fieldName('travelClass')}
        initial={form.travelClass ? String(form.travelClass) : ''}
        mono
        parse={(v) => /^\s*[12]?\s*$/.test(v)}
        onCommit={(v) =>
          onChange(editField(form, 'travelClass', v.trim() === '1' ? 1 : v.trim() === '2' ? 2 : null))
        }
      />
      <Field
        label={fieldName('discount')}
        testID="field-discount"
        initial={form.discount}
        mono
        onCommit={(v) => onChange(editField(form, 'discount', v.trim()))}
      />
      <Field
        label={fieldName('price')}
        initial={form.totalPriceCents !== null ? formatAmount(form.totalPriceCents) : ''}
        placeholder={t('review.placeholders.price')}
        mono
        parse={(v) => !v.trim() || parsePrice(v) !== null}
        onCommit={(v) => onChange(editField(form, 'totalPriceCents', v.trim() ? parsePrice(v) : null))}
      />
      <Field
        label={fieldName('orderNumber')}
        initial={form.orderNumber}
        sensitive
        mono
        onCommit={(v) => onChange(editField(form, 'orderNumber', v.trim()))}
      />
      <Field
        label={fieldName('ticketCode')}
        testID="field-ticketCode"
        initial={form.ticketCode}
        sensitive
        mono
        onCommit={(v) => onChange(editField(form, 'ticketCode', v.trim()))}
      />
      <Labeled label={fieldName('validFrom')}>
        <DateTimeField
          compact
          label={fieldName('validFrom')}
          testID="field-validFrom"
          value={form.validFrom}
          fallback={form.travelDate ?? undefined}
          onChange={(dt) => onChange(editField(form, 'validFrom', dt))}
        />
      </Labeled>
      <Labeled label={fieldName('validUntil')}>
        <DateTimeField
          compact
          label={fieldName('validUntil')}
          testID="field-validUntil"
          value={form.validUntil}
          fallback={form.travelDate ?? undefined}
          onChange={(dt) => onChange(editField(form, 'validUntil', dt))}
        />
      </Labeled>
    </Card>
  );
}

const styles = StyleSheet.create({
  helpLink: { alignSelf: 'flex-start', marginTop: -8 },
  screen: { flex: 1, backgroundColor: colors.background },
  center: { padding: 32, alignItems: 'center', gap: 12 },
  body: { padding: sizes.gutter, gap: 12 },
  flex: { flex: 1 },
  answerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  delayInput: { width: 110, textAlign: 'right' },
  choice: { minHeight: sizes.touchMin, justifyContent: 'center' },
  field: { gap: 4, marginBottom: 6 },
  input: {
    minHeight: sizes.touchMin,
    borderWidth: sizes.cardBorder,
    borderColor: colors.cardBorder,
    borderRadius: radii.card,
    paddingHorizontal: 12,
    fontFamily: fonts.sans,
    fontSize: fontSizes.body,
    color: colors.text,
    backgroundColor: colors.card,
  },
  inputMono: { fontFamily: fonts.mono },
  inputBad: { borderColor: colors.warning },
  leg: { gap: 4, borderTopWidth: sizes.cardBorder, borderTopColor: colors.cardBorder, paddingTop: 8 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: sizes.touchMin,
  },
});
