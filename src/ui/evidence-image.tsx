import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@/i18n';
import { colors, fonts, radii, sizes, weights } from './theme';

/** Preview of an image evidence item; tapping shows the image full screen. */
export function EvidenceImage(props: { uri: string; label: string }) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={props.label}
        testID="evidence-thumb"
      >
        <Image source={{ uri: props.uri }} style={styles.thumb} resizeMode="cover" />
      </Pressable>
      <Modal visible={open} animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <View style={styles.viewer}>
          <Image
            source={{ uri: props.uri }}
            style={styles.full}
            resizeMode="contain"
            accessibilityLabel={props.label}
            testID="evidence-full"
          />
          <Pressable
            onPress={() => setOpen(false)}
            hitSlop={12}
            accessibilityRole="button"
            style={[styles.close, { top: insets.top + 12 }]}
          >
            <Text style={styles.closeText}>✕ {t('common.close')}</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 8,
    borderWidth: sizes.cardBorder,
    borderColor: colors.cardBorder,
    backgroundColor: colors.background,
  },
  viewer: { flex: 1, backgroundColor: '#000' },
  full: { flex: 1 },
  close: {
    position: 'absolute',
    left: 16,
    minHeight: sizes.touchMin,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: radii.button,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  closeText: { fontFamily: fonts.sans, fontWeight: weights.semibold, fontSize: 16, color: colors.onBoard },
});
