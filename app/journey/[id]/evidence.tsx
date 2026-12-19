import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { t } from '@/i18n';
import {
  Button,
  Card,
  FormScrollView,
  Header,
  SectionLabel,
  text,
  TextButton,
  useBottomPadding,
} from '@/ui/components';
import { colors, fonts, fontSizes, radii, sizes } from '@/ui/theme';
import { EmptyEvidenceError, journeyActions } from '@/usecases/journeys';

/** Screen 07: add evidence. */
export default function AddEvidence() {
  const bottomPadding = useBottomPadding();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [image, setImage] = useState<{ uri: string; source: 'photo' | 'screenshot' } | null>(null);
  const [note, setNote] = useState('');
  const [minutes, setMinutes] = useState('');
  const [cancelled, setCancelled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = useRef(false);
  const pending = useRef<string | null>(null);
  useEffect(() => {
    pending.current = image?.uri ?? null;
  }, [image]);

  // Leaving without saving (also via gesture): delete the picked image from the cache.
  useEffect(
    () => () => {
      if (!saved.current && pending.current) journeyActions.discardImage(pending.current);
    },
    [],
  );

  const pick = async (from: 'camera' | 'library') => {
    const uri = await journeyActions.pickImage(from);
    if (!uri) return;
    if (image) journeyActions.discardImage(image.uri);
    setImage({ uri, source: from === 'camera' ? 'photo' : 'screenshot' });
  };

  const save = async () => {
    const m = minutes.trim() ? Number(minutes.trim()) : null;
    if (m !== null && (!Number.isInteger(m) || m < 0)) return setError(t('evidence.empty'));
    try {
      await journeyActions.addEvidence(Number(id), {
        ...(image ? { image } : {}),
        note,
        delayMinutes: m,
        cancelled,
      });
      saved.current = true;
      router.back();
    } catch (e) {
      setError(e instanceof EmptyEvidenceError ? t('evidence.empty') : t('import.saveError'));
    }
  };

  return (
    <FormScrollView contentContainerStyle={bottomPadding}>
      <Header onBack={() => router.back()} title={t('evidence.title')} subtitle={t('evidence.subtitle')} />
      <View style={styles.body}>
        <SectionLabel>{t('evidence.whatLabel')}</SectionLabel>
        <View style={styles.pair}>
          <Source
            title={t('evidence.photo.title')}
            text={t('evidence.photo.text')}
            onPress={() => void pick('camera')}
            testID="evidence-camera"
          />
          <Source
            title={t('evidence.image.title')}
            text={t('evidence.image.text')}
            onPress={() => void pick('library')}
            testID="evidence-library"
          />
        </View>
        {image && (
          <Card>
            <Image source={{ uri: image.uri }} style={styles.preview} resizeMode="contain" />
            <View style={styles.row}>
              <Text style={text.strong}>{t('evidence.attached')}</Text>
              <TextButton
                title={t('evidence.remove')}
                variant="danger"
                style={styles.rowAction}
                onPress={() => {
                  journeyActions.discardImage(image.uri);
                  setImage(null);
                }}
              />
            </View>
          </Card>
        )}
        <Text style={text.strong}>{t('evidence.note')}</Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder={t('evidence.notePlaceholder')}
          placeholderTextColor="#8A94A8"
          multiline
          testID="evidence-note"
          style={[styles.input, styles.note]}
        />
        <View style={styles.row}>
          <Text style={text.strong}>{t('evidence.delayMinutes')}</Text>
          <TextInput
            value={minutes}
            onChangeText={setMinutes}
            keyboardType="number-pad"
            style={[styles.input, styles.minutes]}
          />
        </View>
        <View style={styles.row}>
          <Text style={text.strong}>{t('evidence.cancelled')}</Text>
          <Switch
            value={cancelled}
            onValueChange={setCancelled}
            trackColor={{ true: colors.board, false: colors.cardBorder }}
          />
        </View>
        <Text style={text.small}>{t('evidence.timestampNote')}</Text>
        {error && <Text style={text.warning}>{error}</Text>}
        <Button title={t('evidence.submit')} testID="evidence-submit" onPress={() => void save()} />
      </View>
    </FormScrollView>
  );
}

function Source(props: { title: string; text: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable onPress={props.onPress} testID={props.testID} accessibilityRole="button" style={styles.source}>
      <Text style={text.cardTitle}>{props.title}</Text>
      <Text style={[text.body, { color: colors.textSecondary }]}>{props.text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { padding: sizes.gutter, gap: 12 },
  pair: { flexDirection: 'row', gap: 12 },
  source: {
    flex: 1,
    padding: 14,
    gap: 4,
    minHeight: 96,
    backgroundColor: colors.card,
    borderWidth: sizes.cardBorder,
    borderColor: colors.cardBorder,
    borderRadius: radii.card,
  },
  preview: { width: '100%', height: 180 },
  rowAction: { alignSelf: 'center' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: sizes.touchMin,
  },
  input: {
    borderWidth: sizes.cardBorder,
    borderColor: colors.cardBorder,
    borderRadius: radii.card,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    fontFamily: fonts.sans,
    fontSize: fontSizes.body,
    color: colors.text,
  },
  note: { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 },
  minutes: {
    minWidth: 120,
    minHeight: sizes.buttonMinHeight,
    textAlign: 'right',
    fontFamily: fonts.mono,
    fontSize: 17,
  },
});
