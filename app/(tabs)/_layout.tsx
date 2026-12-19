import { Tabs } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@/i18n';
import { SearchIcon, SettingsIcon, TicketIcon } from '@/ui/icons';
import { SEARCH_READY } from '@/usecases/search';
import { colors, fonts, weights } from '@/ui/theme';

const labelStyle = { fontFamily: fonts.sans, fontWeight: weights.semibold, fontSize: 13 } as const;

export default function TabsLayout() {
  // Fixed height plus the system navigation bar; otherwise, with three-button navigation,
  // the labels end up underneath the system buttons.
  const bottom = useSafeAreaInsets().bottom;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.board,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.cardBorder,
          height: 72 + bottom,
          paddingTop: 6,
          paddingBottom: bottom,
        },
        tabBarLabelStyle: labelStyle,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="tickets"
        options={{
          title: t('tabs.tickets'),
          tabBarButtonTestID: 'tab-tickets',
          tabBarIcon: ({ color }) => <TicketIcon color={String(color)} />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: t('tabs.search'),
          tabBarButtonTestID: 'tab-search',
          // Not available yet: always grey. The tab bar takes its colours from the focused tab, hence per element.
          tabBarIcon: ({ color }) => <SearchIcon color={SEARCH_READY ? String(color) : colors.disabled} />,
          ...(SEARCH_READY
            ? {}
            : {
                tabBarLabel: ({ children }) => <Text style={[labelStyle, styles.disabled]}>{children}</Text>,
                tabBarAccessibilityLabel: t('search.tabComing'),
              }),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t('tabs.settings'),
          tabBarButtonTestID: 'tab-settings',
          tabBarIcon: ({ color }) => <SettingsIcon color={String(color)} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  disabled: { color: colors.disabled },
});
