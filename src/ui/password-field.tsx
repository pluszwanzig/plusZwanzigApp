import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { t } from '@/i18n';
import { colors, fonts, fontSizes, radii, sizes } from './theme';

/** Password field with "Show"; nothing is stored or logged. */
export function PasswordField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: 'new-password' | 'current-password';
  editable?: boolean;
  onSubmit?: () => void;
  /** For automated flows (Maestro). */
  testID?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{props.label}</Text>
      <View style={styles.row}>
        <TextInput
          value={props.value}
          onChangeText={props.onChange}
          secureTextEntry={!visible}
          autoComplete={props.autoComplete}
          autoCapitalize="none"
          autoCorrect={false}
          editable={props.editable ?? true}
          onSubmitEditing={props.onSubmit}
          accessibilityLabel={props.label}
          testID={props.testID}
          style={styles.input}
        />
        <Pressable
          onPress={() => setVisible((v) => !v)}
          hitSlop={8}
          accessibilityRole="button"
          style={styles.toggle}
        >
          <Text style={styles.toggleText}>
            {visible ? t('backup.passwordHide') : t('backup.passwordShow')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { fontFamily: fonts.sans, fontSize: fontSizes.small, color: colors.textSecondary },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: sizes.cardBorder,
    borderColor: colors.cardBorder,
    borderRadius: radii.card,
    backgroundColor: colors.card,
  },
  input: {
    flex: 1,
    minHeight: sizes.buttonMinHeight,
    paddingHorizontal: 14,
    fontFamily: fonts.mono,
    fontSize: fontSizes.cardTitle,
    color: colors.text,
  },
  toggle: { minHeight: sizes.touchMin, justifyContent: 'center', paddingHorizontal: 14 },
  toggleText: { fontFamily: fonts.sans, fontSize: fontSizes.small, color: colors.board },
});
