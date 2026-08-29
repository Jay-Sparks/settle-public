import AsyncStorage from '@react-native-async-storage/async-storage';

const DEMO_KEYS = [
  '@settle/strategyExtraMonthly',
  '@settle/strategyGoal',
  '@settle/roundupsEnabled',
  '@settle/spareCashMonthly',
  '@settle/spareCashCommitment.v1',
  '@settle/spareCashCommitmentExpiryNotice.v1',
  '@settle/strategyAudit.v1',
  '@settle/refinanceCheckpoint.v1',
];

export async function initialisePersonaPreferences(
  strategyExtraMonthly: number
): Promise<void> {
  await AsyncStorage.multiSet([
    ['@settle/strategyExtraMonthly', String(strategyExtraMonthly)],
    ['@settle/roundupsEnabled', 'false'],
    ['@settle/spareCashMonthly', '0'],
  ]);
}

export async function resetDemoStorage(strategyExtraMonthly: number): Promise<void> {
  await AsyncStorage.multiRemove(DEMO_KEYS);
  await initialisePersonaPreferences(strategyExtraMonthly);
}
