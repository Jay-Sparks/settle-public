import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GetRoundupSummaryResponse, MobileApiClient } from '@debtwise/core';
import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = '@settle/roundupsEnabled';
const DEFAULT_ESTIMATE = 15;

export type RoundupData = {
  estimatedMonthly: number;
  enabled: boolean;
};

export function useRoundupData(
  userId: string | null,
  apiClient: MobileApiClient | null
): {
  roundups: RoundupData;
  setEnabled: (enabled: boolean) => void;
  roundupsMonthly: number;
  hydrated: boolean;
  summary: GetRoundupSummaryResponse | null;
  refreshRoundupSummary: () => void;
} {
  const [estimatedMonthly, setEstimatedMonthly] = useState(DEFAULT_ESTIMATE);
  const [enabled, setEnabledState] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [summary, setSummary] = useState<GetRoundupSummaryResponse | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (cancelled) return;
      if (raw === 'true') setEnabledState(true);
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshRoundupSummary = useCallback(() => {
    if (!userId?.trim() || !apiClient) {
      setSummary(null);
      setEstimatedMonthly(DEFAULT_ESTIMATE);
      return;
    }
    void apiClient.getRoundupSummary(userId).then(
      (r) => {
        setSummary(r);
        setEstimatedMonthly(r.estimatedMonthly);
      },
      () => {
        setSummary(null);
        setEstimatedMonthly(DEFAULT_ESTIMATE);
      }
    );
  }, [userId, apiClient]);

  useEffect(() => {
    refreshRoundupSummary();
  }, [refreshRoundupSummary]);

  const setEnabled = useCallback((value: boolean) => {
    setEnabledState(value);
    void AsyncStorage.setItem(STORAGE_KEY, String(value));
  }, []);

  const roundupsMonthly = enabled ? estimatedMonthly : 0;

  return {
    roundups: { estimatedMonthly, enabled },
    setEnabled,
    roundupsMonthly,
    hydrated,
    summary,
    refreshRoundupSummary,
  };
}
