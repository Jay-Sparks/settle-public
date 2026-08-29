import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import type {
  CandidateDebt,
  MobileApiClient,
  PortfolioDashboardStats,
} from '@debtwise/core';
import { DashboardStack } from './DashboardStack';
import { DebtsStack } from './DebtsStack';
import { StrategyStack } from './StrategyStack';
import { theme } from '../ui/theme';

export type MainTabParamList = {
  Plan: undefined;
  Strategy: undefined;
  Debts: undefined;
};

const Tab = createBottomTabNavigator<MainTabParamList>();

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

export function MainTabNavigator({
  userId,
  apiClient,
  portfolioDebts,
  portfolioDashboard,
  onPortfolioUpdated,
}: Props) {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textSecondary,
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tab.Screen
        name="Plan"
        options={{
          tabBarLabel: 'Plan',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home-outline" size={size} color={color} />
          ),
        }}
      >
        {() => (
          <DashboardStack
            userId={userId}
            apiClient={apiClient}
            portfolioDebts={portfolioDebts}
            portfolioDashboard={portfolioDashboard}
            onPortfolioUpdated={onPortfolioUpdated}
          />
        )}
      </Tab.Screen>
      <Tab.Screen
        name="Strategy"
        options={{
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="trending-up-outline" size={size} color={color} />
          ),
        }}
      >
        {() => (
          <StrategyStack
            portfolioDebts={portfolioDebts}
            userId={userId}
            apiClient={apiClient}
            onPortfolioUpdated={onPortfolioUpdated}
          />
        )}
      </Tab.Screen>
      <Tab.Screen
        name="Debts"
        options={{
          tabBarLabel: 'Debts',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="wallet-outline" size={size} color={color} />
          ),
        }}
      >
        {() => (
          <DebtsStack
            userId={userId}
            apiClient={apiClient}
            portfolioDebts={portfolioDebts}
            portfolioDashboard={portfolioDashboard}
            onPortfolioUpdated={onPortfolioUpdated}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}
