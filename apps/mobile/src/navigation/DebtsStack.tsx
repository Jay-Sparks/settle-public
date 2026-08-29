import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type {
  CandidateDebt,
  MobileApiClient,
  PortfolioDashboardStats,
} from '@debtwise/core';
import { AddDebtScreen } from '../screens/AddDebtScreen';
import { DebtsScreen } from '../screens/DebtsScreen';
import { DebtDetailScreen } from '../screens/DebtDetailScreen';
import { theme } from '../ui/theme';

export type DebtsStackParamList = {
  DebtsMain: undefined;
  AddDebt: undefined;
  DebtDetail: { debtId: string };
};

const Stack = createNativeStackNavigator<DebtsStackParamList>();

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

export function DebtsStack({
  userId,
  apiClient,
  portfolioDebts,
  portfolioDashboard,
  onPortfolioUpdated,
}: Props) {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="DebtsMain">
        {({ navigation }) => (
          <DebtsScreen
            userId={userId}
            apiClient={apiClient}
            portfolioDebts={portfolioDebts}
            portfolioDashboard={portfolioDashboard}
            onOpenDebt={(d) =>
              navigation.navigate('DebtDetail', { debtId: d.id })
            }
            onOpenRoundupsModule={() => undefined}
            showBankFeatures={false}
            onAddDebt={() => navigation.navigate('AddDebt')}
          />
        )}
      </Stack.Screen>
      <Stack.Screen
        name="AddDebt"
        options={{
          headerShown: true,
          title: 'Add debt',
          headerTintColor: theme.colors.primary,
        }}
      >
        {({ navigation }) => (
          <AddDebtScreen
            userId={userId}
            apiClient={apiClient}
            portfolioDebts={portfolioDebts}
            onClose={() => navigation.goBack()}
            onSaved={(debts, dashboard) => {
              onPortfolioUpdated(debts, dashboard);
              navigation.goBack();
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
