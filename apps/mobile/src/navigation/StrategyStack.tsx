import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type {
  CandidateDebt,
  MobileApiClient,
  PortfolioDashboardStats,
} from '@debtwise/core';
import { OptimisationSummaryScreen } from '../screens/OptimisationSummaryScreen';
import { ConsolidationExploreScreen } from '../screens/ConsolidationExploreScreen';
import { SmartRefinanceScreen } from '../screens/SmartRefinanceScreen';
import { theme } from '../ui/theme';
import type { StrategyStackParamList } from './strategyNavigation.types';

const Stack = createNativeStackNavigator<StrategyStackParamList>();

type Props = {
  portfolioDebts: CandidateDebt[];
  userId: string;
  apiClient: MobileApiClient;
  onPortfolioUpdated: (
    debts: CandidateDebt[],
    dashboard: PortfolioDashboardStats
  ) => void | Promise<void>;
};

export function StrategyStack({
  portfolioDebts,
  userId,
  apiClient,
  onPortfolioUpdated,
}: Props) {
  return (
    <Stack.Navigator>
      <Stack.Screen name="StrategyMain" options={{ headerShown: false }}>
        {() => (
          <OptimisationSummaryScreen
            confirmedDebts={portfolioDebts}
            userId={userId}
            apiClient={apiClient}
            onPortfolioUpdated={onPortfolioUpdated}
          />
        )}
      </Stack.Screen>
      <Stack.Screen
        name="ConsolidationExplore"
        options={{
          headerShown: true,
          title: 'Consolidation & restructuring',
          headerTintColor: theme.colors.primary,
        }}
      >
        {() => <ConsolidationExploreScreen debts={portfolioDebts} />}
      </Stack.Screen>
      <Stack.Screen
        name="SmartRefinance"
        options={{
          headerShown: true,
          title: 'Smart refinance',
          headerTintColor: theme.colors.primary,
        }}
      >
        {() => (
          <SmartRefinanceScreen
            debts={portfolioDebts}
            userId={userId}
            apiClient={apiClient}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  );
}
