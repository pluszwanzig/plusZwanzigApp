import { RELEASE_REASONS, type ReleaseReason } from '@pluszwanzig/domain';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '@/i18n';
import { text } from './components';
import { colors, fonts, fontSizes, radii, sizes, weights } from './theme';

/** Radio list of the reasons for a lifted train binding (screen 06, also when adding a ticket). */
export function ReasonPicker(props: { value: ReleaseReason; onChange: (r: ReleaseReason) => void }) {
  return (
    <>
      {RELEASE_REASONS.map((r) => (
        <Choice
          key={r}
          selected={r === props.value}
          onPress={() => props.onChange(r)}
          testID={`reason-${r}`}
          title={t(`release.reasons.${r}.title`)}
          text={t(`release.reasons.${r}.text`)}
        />
      ))}
    </>
  );
}

/** One option of a radio list as a card: title, optional explanation. */
export function Choice(props: {
  selected: boolean;
  onPress: () => void;
  title: string;
  text?: string;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      testID={props.testID}
      accessibilityRole="radio"
      accessibilityState={{ selected: props.selected }}
      style={[styles.option, props.selected && styles.optionSelected]}
    >
      <View style={[styles.radio, props.selected && styles.radioSelected]}>
        {props.selected && <View style={styles.dot} />}
      </View>
      <View style={styles.flex}>
        <Text style={text.cardTitle}>{props.title}</Text>
        {props.text ? <Text style={[text.body, styles.secondary]}>{props.text}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 16,
    minHeight: 64,
    backgroundColor: colors.card,
    borderWidth: sizes.cardBorder,
    borderColor: colors.cardBorder,
    borderRadius: radii.card,
  },
  optionSelected: { borderColor: colors.board },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#8A94A8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.board },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.board },
  flex: { flex: 1 },
  secondary: {
    color: colors.textSecondary,
    fontFamily: fonts.sans,
    fontSize: fontSizes.body,
    fontWeight: weights.regular,
  },
});
