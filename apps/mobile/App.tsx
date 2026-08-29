import React, { useCallback, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { NavigationContainer, DefaultTheme, type Theme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import type { CandidateDebt, MobileApiClient, PortfolioDashboardStats } from '@debtwise/core';
import { MainTabNavigator } from './src/navigation/MainTabNavigator';
import { theme } from './src/ui/theme';
import { ScreenSafeArea } from './src/ui/ScreenSafeArea';
import { PrimaryButton } from './src/ui/PrimaryButton';
import { LocalDemoApiClient } from './src/demo/LocalDemoApiClient';
import {
  DEMO_PERSONAS,
  freshPersonaDebts,
  SARAH_DEMO,
  type DemoPersona,
} from './src/demo/sarah';
import { resetDemoStorage } from './src/demo/demoStorage';

const navTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: theme.colors.primary,
    background: theme.colors.background,
    card: theme.colors.surface,
    text: theme.colors.textPrimary,
    border: theme.colors.border,
    notification: theme.colors.primary,
  },
};

export default function App() {
  const { width, height } = useWindowDimensions();
  const [iconsLoaded] = useFonts(Ionicons.font);
  const useDesktopViewport = Platform.OS === 'web' && width >= 700;

  if (!iconsLoaded) return null;

  return (
    <SafeAreaProvider>
      <View
        style={{
          flex: 1,
          alignItems: useDesktopViewport ? 'center' : 'stretch',
          justifyContent: useDesktopViewport ? 'center' : 'flex-start',
          backgroundColor: useDesktopViewport ? '#e9ece8' : theme.colors.background,
        }}
      >
        <View
          style={{
            flex: useDesktopViewport ? undefined : 1,
            width: '100%',
            maxWidth: useDesktopViewport ? 420 : undefined,
            height: useDesktopViewport ? Math.min(860, height - 32) : undefined,
            overflow: 'hidden',
            backgroundColor: theme.colors.background,
            borderWidth: useDesktopViewport ? 1 : 0,
            borderColor: theme.colors.border,
          }}
        >
          <DemoApp />
        </View>
      </View>
    </SafeAreaProvider>
  );
}

function DemoApp() {
  const [entered, setEntered] = useState(false);
  const [selectedPersona, setSelectedPersona] = useState<DemoPersona>(SARAH_DEMO);
  const [debts, setDebts] = useState<CandidateDebt[]>(() => freshPersonaDebts(SARAH_DEMO));
  const [dashboard, setDashboard] = useState<PortfolioDashboardStats | null>(null);
  const [instance, setInstance] = useState(0);

  const onPortfolioChanged = useCallback((next: CandidateDebt[], stats: PortfolioDashboardStats) => {
    setDebts(next);
    setDashboard(stats);
  }, []);
  const api = useMemo(
    () => new LocalDemoApiClient(debts, onPortfolioChanged),
    // A new adapter is intentionally created only for a full reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [instance, onPortfolioChanged]
  );

  const enter = async (persona: DemoPersona) => {
    await resetDemoStorage(persona.strategyExtraMonthly);
    setSelectedPersona(persona);
    setDebts(freshPersonaDebts(persona));
    setDashboard(null);
    setInstance((value) => value + 1);
    setEntered(true);
  };

  const reset = async () => {
    await resetDemoStorage(selectedPersona.strategyExtraMonthly);
    const restored = freshPersonaDebts(selectedPersona);
    setDebts(restored);
    setDashboard(null);
    setInstance((value) => value + 1);
  };

  const changePersona = () => setEntered(false);

  if (!entered) {
    return (
      <ScreenSafeArea style={{ justifyContent: 'center', paddingHorizontal: theme.spacing.lg }}>
        <Text style={{ ...theme.typography.wordmark, color: theme.colors.primary, marginBottom: theme.spacing.sm }}>
          SETTLE
        </Text>
        <Text style={{ ...theme.typography.headingLarge, color: theme.colors.textPrimary, marginBottom: theme.spacing.sm }}>
          Try Settle
        </Text>
        <Text style={{ ...theme.typography.body, color: theme.colors.textSecondary, lineHeight: 22, marginBottom: theme.spacing.lg }}>
          Explore how Settle builds and updates a debt repayment strategy. The personas and all financial data in this demo are fictional.
        </Text>
        {DEMO_PERSONAS.map((persona) => (
          <View key={persona.id} style={{ backgroundColor: theme.colors.surface, borderRadius: theme.radius.card, padding: theme.spacing.md, marginBottom: theme.spacing.md }}>
            <Text style={{ fontWeight: '700', color: theme.colors.textPrimary, marginBottom: 6 }}>{persona.label}</Text>
            <Text style={{ color: theme.colors.textSecondary, lineHeight: 20, marginBottom: theme.spacing.md }}>{persona.description}</Text>
            <PrimaryButton title={`Try as ${persona.displayName}`} onPress={() => void enter(persona)} />
          </View>
        ))}
      </ScreenSafeArea>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ minHeight: 36, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.colors.tintPrimary }}>
        <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>Fictional portfolio demo</Text>
        <View style={{ flexDirection: 'row', gap: 14 }}>
          <Pressable accessibilityRole="button" onPress={changePersona}>
            <Text style={{ color: theme.colors.primary, fontWeight: '700', fontSize: 12 }}>Change persona</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => void reset()}>
            <Text style={{ color: theme.colors.primary, fontWeight: '700', fontSize: 12 }}>Reset demo</Text>
          </Pressable>
        </View>
      </View>
      <NavigationContainer theme={navTheme} key={instance}>
        <MainTabNavigator
          userId={`demo-${selectedPersona.id}`}
          apiClient={api as unknown as MobileApiClient}
          portfolioDebts={debts}
          portfolioDashboard={dashboard}
          onPortfolioUpdated={onPortfolioChanged}
        />
      </NavigationContainer>
    </View>
  );
}
