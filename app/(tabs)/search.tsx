import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatDate } from '@/lib/format';
import { t } from '@/i18n';
import { Card, FormScrollView, Header, Hint, routeText, SectionLabel, text } from '@/ui/components';
import { colors, fonts, radii, sizes, weights } from '@/ui/theme';
import type { JourneyListItem } from '@/usecases/journeys';
import { SEARCH_READY, stationSearch, useRouteSearch, type Station } from '@/usecases/search';

interface Picked {
  eva: number | null;
  name: string;
}

/** Screen 10: do I still have something for this? Offline, using the bundled station list. */
export default function Search() {
  const router = useRouter();
  const [from, setFrom] = useState<Picked | null>(null);
  const [to, setTo] = useState<Picked | null>(null);
  const result = useRouteSearch(from, to);
  const show = (id: number) => router.push({ pathname: '/tickets/[id]', params: { id: String(id) } });

  return (
    <FormScrollView>
      <Header badge title={t('search.title')} subtitle={t('search.subtitle')} />
      <View style={styles.body}>
        {!SEARCH_READY && (
          <Hint>
            <Text style={text.strong}>{t('search.comingTitle')}</Text>
            <Text style={text.body}>{t('search.comingText')}</Text>
          </Hint>
        )}
        <View style={!SEARCH_READY && styles.unavailable} pointerEvents={SEARCH_READY ? 'auto' : 'none'}>
          <StationField label={t('search.from')} onPick={setFrom} editable={SEARCH_READY} />
          <StationField label={t('search.to')} onPick={setTo} editable={SEARCH_READY} />
        </View>
        {result && (
          <>
            <SectionLabel>{t('search.hits', { count: result.hits.length })}</SectionLabel>
            {result.hits.length === 0 && <Text style={text.body}>{t('search.noHits')}</Text>}
            {result.hits.map((j) => (
              <HitCard key={j.id} j={j} onPress={() => show(j.id)} />
            ))}
            {result.reverse.length > 0 && <SectionLabel>{t('search.hintsLabel')}</SectionLabel>}
            {result.reverse.map((j) => (
              <Pressable key={j.id} onPress={() => show(j.id)} accessibilityRole="button">
                <Card>
                  <Text style={text.cardTitle}>{routeText(j.from, j.to)}</Text>
                  <Text style={text.mono}>
                    {[j.train, formatDate(j.travelDate)].filter(Boolean).join(' · ')}
                  </Text>
                  <Text style={text.info}>{t('search.reverseTitle')}</Text>
                  <Text style={text.small}>
                    {t('search.reverseText', {
                      from: j.from,
                      to: j.to,
                      date: formatDate(j.usableUntil),
                    })}
                  </Text>
                </Card>
              </Pressable>
            ))}
          </>
        )}
      </View>
    </FormScrollView>
  );
}

function HitCard({ j, onPress }: { j: JourneyListItem; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      <Card>
        <Text style={text.cardTitle}>{routeText(j.from, j.to)}</Text>
        <Text style={text.mono}>{[j.train, formatDate(j.travelDate)].filter(Boolean).join(' · ')}</Text>
        <Text style={text.usable}>{t('list.usableUntil', { date: formatDate(j.usableUntil) })}</Text>
      </Card>
    </Pressable>
  );
}

/** Station field with suggestions. Without a selection, the typed name counts. */
function StationField(props: { label: string; onPick: (p: Picked | null) => void; editable: boolean }) {
  const { label, onPick } = props;
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const suggestions = useMemo<Station[]>(() => (open ? stationSearch.suggest(value) : []), [value, open]);
  const pick = (s: Station) => {
    setValue(s.name);
    setOpen(false);
    onPick({ eva: s.eva, name: s.name });
  };
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={(t) => {
          setValue(t);
          setOpen(true);
          onPick(t.trim() ? { eva: null, name: t.trim() } : null);
        }}
        placeholder={t('search.placeholder')}
        placeholderTextColor="#8A94A8"
        autoCorrect={false}
        editable={props.editable}
        style={styles.input}
      />
      {suggestions.map((s) => (
        <Pressable key={s.eva} onPress={() => pick(s)} style={styles.suggestion} accessibilityRole="button">
          <Text style={text.body}>{s.name}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: sizes.gutter, gap: 12 },
  unavailable: { gap: 12, opacity: 0.4 },
  field: { gap: 6 },
  label: { fontFamily: fonts.sans, fontWeight: weights.semibold, fontSize: 15, color: colors.textSecondary },
  input: {
    minHeight: 56,
    borderWidth: sizes.cardBorder,
    borderColor: colors.cardBorder,
    borderRadius: radii.card,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    fontFamily: fonts.sans,
    fontWeight: weights.semibold,
    fontSize: 17,
    color: colors.text,
  },
  suggestion: {
    minHeight: sizes.touchMin,
    justifyContent: 'center',
    paddingHorizontal: 16,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
  },
});
