import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type {
  CandidateDebt,
  MobileApiClient,
  PortfolioDashboardStats,
} from '@debtwise/core';
import { DashboardScreen } from '../screens/DashboardScreen';
import { DebtDetailScreen } from '../screens/DebtDetailScreen';
import { theme } from '../ui/theme';

export type DashboardStackParamList = {
  DashboardMain: undefined;
  DebtDetail: { debtId: string };
};

const Stack = createNativeStackNavigator<DashboardStackParamList>();

type Props = {
  userId: string;
  apiClient: MobileApiClient;
  portfolioDebts: CandidateDebt[];
  portfolioDashboard: PortfolioDashboardStats | null;
  onPortfolioUpdated: (
    debts: CandidateDebt[],
    dashboard: PortfolioDashboardStats
  ) => void;
};

export function DashboardStack({
  userId,
  apiClient,
  portfolioDebts,
  portfolioDashboard,
  onPortfolioUpdated,
}: Props) {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="DashboardMain">
        {({ navigation }) => (
          <DashboardScreen
            userId={userId}
            apiClient={apiClient}
            confirmedDebts={portfolioDebts}
            dashboard={portfolioDashboard}
            publicDemo
            onPortfolioUpdated={onPortfolioUpdated}
            onOpenDebt={(d) =>
              navigation.navigate('DebtDetail', { debtId: d.id })
            }
            onExploreOptimisation={() => {
              const parent = navigation.getParent();
              if (parent) {
                parent.navigate('Strategy' as never);
              }
            }}
            onAddDebt={() => {
              const parent = navigation.getParent();
              if (parent) {
                parent.navigate(
                  'Debts' as never,
                  { screen: 'AddDebt' } as never
                );
              }
            }}
          />
        )}
      </Stack.Screen>
      <Stack.Screen
        name="DebtDetail"
        options={{
          headerShown: true,
          title: 'Debt details',
          headerTintColor: theme.colors.primary,
        }}
      >
        {({ navigation, route }) => (
          <DebtDetailScreen
            debtId={route.params.debtId}
            debts={portfolioDebts}
            userId={userId}
            apiClient={apiClient}
            onClose={() => navigation.goBack()}
            onSaved={(debts, dashboard) => {
              onPortfolioUpdated(debts, dashboard);
              navigation.goBack();
            }}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  );
}
