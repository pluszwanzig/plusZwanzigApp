import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import type { LocalDate, LocalDateTime } from '@pluszwanzig/domain';
import { useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDate, formatDateTime } from '@/lib/format';
import { pickedDate, pickedTime, toPickerDate } from '@/lib/picker-date';
import { t } from '@/i18n';
import { ChevronIcon } from './icons';
import { colors, fonts, fontSizes, labelLetterSpacing, radii, sizes, weights } from './theme';

/**
 * Bottom padding for screens outside the tabs: room for the system navigation bar
 * (three buttons or gesture bar), so nothing disappears underneath.
 */
export function useBottomPadding(extra = 24): { paddingBottom: number } {
  return { paddingBottom: useSafeAreaInsets().bottom + extra };
}

/**
 * Scrolling screen with input fields. The app draws edge to edge, so Android no longer shrinks the window
 * for the keyboard; this view makes room itself, and the focused field scrolls into view.
 */
export function FormScrollView(props: ScrollViewProps) {
  return (
    <KeyboardAvoidingView behavior="padding" style={s.flex}>
      <ScrollView keyboardShouldPersistTaps="handled" {...props} />
    </KeyboardAvoidingView>
  );
}

/**
 * Fixed blue strip behind the transparent system status bar. Every screen starts blue at the top, so
 * scrolled content disappears underneath instead of running into the clock and icons.
 */
export function StatusBarBackdrop() {
  const height = useSafeAreaInsets().top;
  return <View pointerEvents="none" style={[s.statusBarBackdrop, { height }]} />;
}

/** Blue header with optional back button, help button, badge, title and subtitle. */
export function Header(props: {
  title: ReactNode;
  subtitle?: string;
  badge?: boolean;
  onBack?: () => void;
  /** On a modal screen: "✕ Close" instead of "‹ Back". */
  close?: boolean;
  /** Shows a "?" button at the top right that opens the help. */
  onHelp?: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: insets.top + (props.onBack ? 12 : 24) }]}>
      {props.onHelp && (
        <Pressable
          onPress={props.onHelp}
          hitSlop={10}
          testID="help-button"
          accessibilityRole="button"
          accessibilityLabel={t('help.open')}
          style={({ pressed }) => [s.helpButton, { top: insets.top + 22 }, pressed && s.helpButtonPressed]}
        >
          <Text style={s.helpButtonText}>?</Text>
        </Pressable>
      )}
      {props.onBack && (
        <Pressable
          onPress={props.onBack}
          hitSlop={12}
          style={s.back}
          accessibilityRole="button"
          testID="header-back"
        >
          <Text style={s.backText}>{props.close ? `✕ ${t('common.close')}` : `‹ ${t('common.back')}`}</Text>
        </Pressable>
      )}
      {props.badge && (
        <View style={s.badge}>
          <Text style={s.badgeText}>{t('app.name')}</Text>
        </View>
      )}
      <Text style={s.title}>{props.title}</Text>
      {props.subtitle ? <Text style={s.subtitle}>{props.subtitle}</Text> : null}
    </View>
  );
}

/** "Köln Hbf → Hamburg Hbf" */
export function routeText(from: string, to: string): string {
  return `${from} → ${to}`;
}

export function Card(props: {
  children: ReactNode;
  tone?: 'normal' | 'delay' | 'ok' | 'muted';
  style?: StyleProp<ViewStyle>;
}) {
  const tone = props.tone ?? 'normal';
  return <View style={[s.card, toneStyle[tone], props.style]}>{props.children}</View>;
}

const toneStyle = StyleSheet.create({
  normal: {},
  delay: { borderColor: colors.delayBorder, backgroundColor: colors.card },
  ok: { borderColor: '#8CC9A3', backgroundColor: '#E3F2E8' },
  muted: { backgroundColor: '#F3F6FB' },
});

export function Row(props: { label: string; value: ReactNode; mono?: boolean; valueColor?: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{props.label}</Text>
      <Text
        style={[
          props.mono ? s.rowValueMono : s.rowValue,
          props.valueColor ? { color: props.valueColor } : null,
        ]}
      >
        {props.value}
      </Text>
    </View>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return <Text style={s.section}>{children.toUpperCase()}</Text>;
}

export function Button(props: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** For automated UI tests (Maestro), independent of the language. */
  testID?: string;
}) {
  const variant = props.variant ?? 'primary';
  const primary = variant !== 'secondary';
  return (
    <Pressable
      onPress={props.disabled ? undefined : props.onPress}
      testID={props.testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!props.disabled }}
      style={({ pressed }) => [
        s.button,
        primary ? s.buttonPrimary : s.buttonSecondary,
        variant === 'danger' && s.buttonDanger,
        pressed &&
          !props.disabled &&
          (variant === 'primary' ? { backgroundColor: colors.boardPressed } : { opacity: 0.7 }),
        props.disabled && s.buttonDisabled,
        props.style,
      ]}
    >
      <Text style={[s.buttonText, { color: primary ? colors.onBoard : colors.board }]}>{props.title}</Text>
    </Pressable>
  );
}

/**
 * Low-emphasis action without a frame (Material "text button"): coloured label, ripple when pressed,
 * 48 dp touch target. `danger` for deleting and removing; the confirmation stays with the caller.
 */
export function TextButton(props: {
  title: string;
  onPress?: () => void;
  variant?: 'normal' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const danger = props.variant === 'danger';
  return (
    <Pressable
      onPress={props.disabled ? undefined : props.onPress}
      testID={props.testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!props.disabled }}
      android_ripple={props.disabled ? undefined : { color: danger ? colors.dangerPressed : colors.pressed }}
      style={[s.textButton, props.disabled && s.buttonDisabled, props.style]}
    >
      <Text style={[s.textButtonText, { color: danger ? colors.danger : colors.board }]}>{props.title}</Text>
    </Pressable>
  );
}

/** Full-width row that opens another screen: label on the left, chevron on the right. */
export function NavRow(props: { title: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      onPress={props.onPress}
      testID={props.testID}
      accessibilityRole="button"
      android_ripple={{ color: colors.pressed }}
      style={s.navRow}
    >
      <Text style={s.navRowText}>{props.title}</Text>
      <ChevronIcon color={colors.textTertiary} />
    </Pressable>
  );
}

export function Chip(props: { children: string; tone?: 'delay' | 'neutral' | 'ok' }) {
  const tone = props.tone ?? 'delay';
  return (
    <View style={[s.chip, tone === 'delay' ? s.chipDelay : tone === 'ok' ? s.chipOk : s.chipNeutral]}>
      <Text style={s.chipText}>{props.children}</Text>
    </View>
  );
}

/** Yellow notice box. */
export function Hint(props: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <View style={[s.hint, props.style]} testID={props.testID}>
      {props.children}
    </View>
  );
}

export function ComingSoon() {
  return <Text style={s.coming}>{t('common.comingSoon')}</Text>;
}

export const text = StyleSheet.create({
  cardTitle: {
    fontFamily: fonts.sans,
    fontWeight: weights.bold,
    fontSize: fontSizes.cardTitle,
    color: colors.text,
  },
  mono: {
    fontFamily: fonts.mono,
    fontWeight: weights.medium,
    fontSize: fontSizes.body,
    color: colors.textSecondary,
  },
  body: { fontFamily: fonts.sans, fontSize: fontSizes.body, color: colors.text },
  small: { fontFamily: fonts.sans, fontSize: fontSizes.small, color: colors.textTertiary },
  strong: {
    fontFamily: fonts.sans,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.text,
  },
  usable: {
    fontFamily: fonts.sans,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.usable,
  },
  warning: {
    fontFamily: fonts.sans,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.warning,
  },
  info: {
    fontFamily: fonts.sans,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.board,
  },
});

const s = StyleSheet.create({
  flex: { flex: 1 },
  statusBarBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.board },
  header: { backgroundColor: colors.board, paddingHorizontal: 20, paddingBottom: 22, gap: 6 },
  back: { minHeight: sizes.touchMin, justifyContent: 'center', alignSelf: 'flex-start' },
  // 30 dp circle, level with the badge; hitSlop keeps the touch target above 48 dp.
  helpButton: {
    position: 'absolute',
    right: 20,
    zIndex: 1,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpButtonPressed: { backgroundColor: 'rgba(255,255,255,0.3)' },
  helpButtonText: {
    fontFamily: fonts.sans,
    fontWeight: weights.bold,
    fontSize: 17,
    lineHeight: 20,
    color: colors.onBoard,
  },
  backText: {
    fontFamily: fonts.sans,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.onBoardSecondary,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.delay,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: {
    fontFamily: fonts.mono,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.text,
  },
  title: {
    fontFamily: fonts.sans,
    fontWeight: weights.bold,
    fontSize: fontSizes.title,
    color: colors.onBoard,
  },
  subtitle: { fontFamily: fonts.sans, fontSize: fontSizes.body, color: colors.onBoardSecondary },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.cardBorder,
    borderWidth: sizes.cardBorder,
    borderRadius: radii.card,
    padding: 16,
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 28,
    alignItems: 'center',
  },
  rowLabel: { fontFamily: fonts.sans, fontSize: fontSizes.body, color: colors.textSecondary },
  rowValue: {
    fontFamily: fonts.sans,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  rowValueMono: {
    fontFamily: fonts.mono,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  section: {
    fontFamily: fonts.mono,
    fontWeight: weights.bold,
    fontSize: fontSizes.label,
    letterSpacing: labelLetterSpacing,
    color: colors.text,
    marginTop: 8,
  },
  button: {
    minHeight: sizes.buttonMinHeight,
    borderRadius: radii.button,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: colors.board },
  buttonDanger: { backgroundColor: colors.danger },
  buttonSecondary: {
    backgroundColor: colors.card,
    borderWidth: sizes.cardBorder,
    borderColor: colors.cardBorder,
  },
  buttonDisabled: { opacity: 0.4 },
  buttonText: { fontFamily: fonts.sans, fontWeight: weights.bold, fontSize: 16 },
  // Negative margin: the label lines up with the text around it, the touch area reaches beyond.
  textButton: {
    minHeight: sizes.buttonMinHeight,
    paddingHorizontal: 12,
    marginHorizontal: -12,
    borderRadius: radii.button,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    overflow: 'hidden',
  },
  textButtonText: { fontFamily: fonts.sans, fontWeight: weights.semibold, fontSize: fontSizes.body },
  navRow: {
    minHeight: sizes.buttonMinHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    backgroundColor: colors.card,
    borderColor: colors.cardBorder,
    borderWidth: sizes.cardBorder,
    borderRadius: radii.card,
    overflow: 'hidden',
  },
  navRowText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.text,
  },
  chip: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3 },
  chipDelay: { backgroundColor: colors.delay },
  chipNeutral: { backgroundColor: '#E4EAF5' },
  chipOk: { backgroundColor: '#CDEBD8' },
  chipText: {
    fontFamily: fonts.mono,
    fontWeight: weights.semibold,
    fontSize: fontSizes.body,
    color: colors.text,
  },
  hint: {
    backgroundColor: colors.delaySurface,
    borderColor: colors.delayBorder,
    borderWidth: sizes.cardBorder,
    borderRadius: radii.card,
    padding: 14,
    gap: 4,
  },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(14,26,51,0.45)' },
  sheet: {
    backgroundColor: colors.background,
    padding: 20,
    paddingBottom: 32,
    gap: 12,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
  },
  dateInput: {
    minHeight: sizes.buttonMinHeight,
    minWidth: 150,
    borderWidth: sizes.cardBorder,
    borderColor: colors.cardBorder,
    borderRadius: radii.card,
    paddingHorizontal: 14,
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  dateInputCompact: { minHeight: sizes.touchMin, minWidth: 0, paddingHorizontal: 12 },
  dateText: { fontFamily: fonts.mono, fontWeight: weights.semibold, fontSize: 17, color: colors.text },
  datePlaceholder: { color: '#8A94A8', fontFamily: fonts.sans, fontWeight: weights.regular },
  coming: {
    fontFamily: fonts.sans,
    fontSize: fontSizes.small,
    color: colors.textTertiary,
    fontStyle: 'italic',
  },
});

/** Bottom sheet for choices and short dialogs. Closes via the back button or a tap outside. */
export function Sheet(props: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={props.onClose}>
      <Pressable style={s.sheetBackdrop} onPress={props.onClose} accessibilityLabel={t('common.cancel')} />
      <View style={s.sheet}>
        <Text style={text.cardTitle}>{props.title}</Text>
        {props.children}
      </View>
    </Modal>
  );
}

type PickerStep = { mode: 'date' | 'time'; date: LocalDate };

/**
 * Tappable field that opens the system picker (calendar or clock) instead of typing text.
 * `dateTime` asks for the day first, then the time; cancelling either step discards both.
 */
function PickerField(props: {
  kind: 'date' | 'time' | 'dateTime';
  shown: string | null;
  placeholder: string;
  start: { date: LocalDate; time?: string };
  min?: LocalDate;
  max?: LocalDate;
  label?: string;
  invalid?: boolean;
  compact?: boolean;
  testID?: string;
  onPick: (date: LocalDate, time: string) => void;
}) {
  const [step, setStep] = useState<PickerStep | null>(null);
  // Empty range (e.g. before the travel date): no bounds, the rule reports itself on save.
  const bounded = props.min && props.max ? props.min <= props.max : true;
  const onChange = (event: DateTimePickerEvent, picked?: Date) => {
    const current = step;
    setStep(null);
    if (event.type !== 'set' || !picked || !current) return;
    if (current.mode === 'date') {
      const date = pickedDate(picked);
      if (props.kind === 'dateTime') return setStep({ mode: 'time', date });
      return props.onPick(date, props.start.time ?? '00:00');
    }
    props.onPick(current.date, pickedTime(picked));
  };
  return (
    <>
      <Pressable
        onPress={() => setStep({ mode: props.kind === 'time' ? 'time' : 'date', date: props.start.date })}
        testID={props.testID}
        accessibilityRole="button"
        accessibilityLabel={props.label ? `${props.label}: ${props.shown ?? props.placeholder}` : undefined}
        style={[
          s.dateInput,
          props.compact && s.dateInputCompact,
          props.invalid && { borderColor: colors.warning },
        ]}
      >
        <Text style={[s.dateText, !props.shown && s.datePlaceholder]}>
          {props.shown ?? props.placeholder}
        </Text>
      </Pressable>
      {step && (
        <DateTimePicker
          mode={step.mode}
          value={toPickerDate(step.date, props.start.time)}
          minimumDate={bounded && props.min ? toPickerDate(props.min, '00:00') : undefined}
          maximumDate={bounded && props.max ? toPickerDate(props.max, '23:59') : undefined}
          is24Hour
          onChange={onChange}
        />
      )}
    </>
  );
}

/** Date via the system calendar; only days from `min` to `max` can be picked. */
export function DateField(props: {
  value: LocalDate | null;
  onChange: (d: LocalDate) => void;
  fallback?: LocalDate;
  min?: LocalDate;
  max?: LocalDate;
  label?: string;
  invalid?: boolean;
  compact?: boolean;
  testID?: string;
}) {
  return (
    <PickerField
      {...props}
      kind="date"
      shown={props.value ? formatDate(props.value) : null}
      placeholder={t('picker.date')}
      start={{ date: props.value ?? props.fallback ?? props.max ?? props.min ?? todayOnDevice() }}
      onPick={(d) => props.onChange(d)}
    />
  );
}

/** Time "HH:MM" via the system clock. */
export function TimeField(props: {
  value: string | null;
  onChange: (hhmm: string) => void;
  label?: string;
  invalid?: boolean;
  compact?: boolean;
  testID?: string;
}) {
  return (
    <PickerField
      {...props}
      kind="time"
      shown={props.value}
      placeholder={t('picker.time')}
      start={{ date: todayOnDevice(), time: props.value ?? '12:00' }}
      onPick={(_, t) => props.onChange(t)}
    />
  );
}

/** Date and time one after another; value as "2026-12-19T06:19". */
export function DateTimeField(props: {
  value: LocalDateTime | null;
  onChange: (dt: LocalDateTime) => void;
  fallback?: LocalDate;
  label?: string;
  invalid?: boolean;
  compact?: boolean;
  testID?: string;
}) {
  return (
    <PickerField
      {...props}
      kind="dateTime"
      shown={props.value ? formatDateTime(props.value) : null}
      placeholder={t('picker.dateTime')}
      start={{
        date: props.value?.slice(0, 10) ?? props.fallback ?? todayOnDevice(),
        time: props.value?.slice(11, 16) ?? '00:00',
      }}
      onPick={(d, t) => props.onChange(`${d}T${t}`)}
    />
  );
}

const todayOnDevice = () => pickedDate(new Date());
