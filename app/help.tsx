import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { t } from '@/i18n';
import { Card, Chip, Header, Hint, SectionLabel, text, TextButton, useBottomPadding } from '@/ui/components';
import { ChevronIcon } from '@/ui/icons';
import { colors, sizes } from '@/ui/theme';

const FAQ_URL = 'https://www.bahn.de/faq/zugbindung-aufgehoben-bedeutung';
const RIGHTS_URL = 'https://www.bahn.de/service/informationen-buchung/fahrgastrechte';

const DB_ITEMS = ['when', 'trains', 'regional', 'certificate', 'money'] as const;
const APP_ITEMS = ['planned', 'deadline', 'evidence', 'control', 'data', 'phone'] as const;

/**
 * Help as a modal screen: what Deutsche Bahn's FAQ says (summarised, with a link to the source) and how the
 * app works, visually separated. `?q=db.when` opens that question.
 */
export default function Help() {
  const router = useRouter();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const [open, setOpen] = useState<string | undefined>(q);
  const toggle = (id: string) => setOpen((o) => (o === id ? undefined : id));

  return (
    <ScrollView contentContainerStyle={useBottomPadding()} testID="help-screen">
      <Header title={t('help.title')} subtitle={t('help.subtitle')} onBack={() => router.back()} close />
      <View style={styles.body}>
        <View style={[styles.part, styles.partDb]}>
          <View style={styles.partHead}>
            <Chip tone="neutral">{t('help.db.badge')}</Chip>
            <SectionLabel>{t('help.db.section')}</SectionLabel>
          </View>
          <Text style={text.small}>{t('help.db.intro')}</Text>
          <Hint testID="help-tip">
            <Text style={text.strong}>{t('help.db.tipTitle')}</Text>
            <Text style={text.body}>{t('help.db.tipText')}</Text>
          </Hint>
          {DB_ITEMS.map((id) => (
            <Item
              key={id}
              id={`db.${id}`}
              question={t(`help.db.${id}.q`)}
              answer={t(`help.db.${id}.a`)}
              open={open === `db.${id}`}
              onToggle={toggle}
            >
              {id === 'money' && <ExternalLink title={t('help.db.money.link')} url={RIGHTS_URL} />}
            </Item>
          ))}
          <ExternalLink title={t('help.db.link')} url={FAQ_URL} testID="help-db-faq" />
        </View>

        <View style={[styles.part, styles.partApp]}>
          <View style={styles.partHead}>
            <Chip>{t('app.name')}</Chip>
            <SectionLabel>{t('help.app.section')}</SectionLabel>
          </View>
          <Text style={text.small}>{t('help.app.intro')}</Text>
          {APP_ITEMS.map((id) => (
            <Item
              key={id}
              id={`app.${id}`}
              question={t(`help.app.${id}.q`)}
              answer={t(`help.app.${id}.a`)}
              open={open === `app.${id}`}
              onToggle={toggle}
            />
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

/** Question that expands to its answer when tapped. */
function Item(props: {
  id: string;
  question: string;
  answer: string;
  open: boolean;
  onToggle: (id: string) => void;
  children?: ReactNode;
}) {
  return (
    <Card style={styles.item}>
      <Pressable
        onPress={() => props.onToggle(props.id)}
        testID={`help-${props.id}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: props.open }}
        android_ripple={{ color: colors.pressed }}
        style={styles.question}
      >
        <Text style={[text.strong, styles.questionText]}>{props.question}</Text>
        <View style={props.open ? styles.chevronOpen : undefined}>
          <ChevronIcon color={colors.textTertiary} />
        </View>
      </Pressable>
      {props.open && (
        <View style={styles.answer} testID={`help-${props.id}-answer`}>
          <Text style={text.body}>{props.answer}</Text>
          {props.children}
        </View>
      )}
    </Card>
  );
}

/** Opens the browser; the app itself has no internet access. */
function ExternalLink(props: { title: string; url: string; testID?: string }) {
  return (
    <TextButton
      title={`${props.title} ↗`}
      testID={props.testID}
      onPress={() => void Linking.openURL(props.url)}
      style={styles.link}
    />
  );
}

const styles = StyleSheet.create({
  body: { padding: sizes.gutter, gap: 24 },
  part: { gap: 10, paddingLeft: 12, borderLeftWidth: 4 },
  partDb: { borderLeftColor: colors.board },
  partApp: { borderLeftColor: colors.delay },
  partHead: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  item: { padding: 0, gap: 0, overflow: 'hidden' },
  question: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: sizes.touchMin + 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  questionText: { flex: 1 },
  chevronOpen: { transform: [{ rotate: '90deg' }] },
  answer: { paddingHorizontal: 16, paddingBottom: 14, gap: 8 },
  link: { alignSelf: 'flex-start' },
});
