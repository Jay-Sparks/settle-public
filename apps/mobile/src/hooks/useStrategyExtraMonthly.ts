import AsyncStorage from '@react-native-async-storage/async-storage';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = '@settle/strategyExtraMonthly';

/** No overpayment assumed — user chooses optional scenarios. */
const DEFAULT_EXTRA = 0;

function clampExtra(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_EXTRA;
  const r = Math.round(n / 5) * 5;
  return Math.max(0, Math.min(500, r));
}

type SetExtra = React.Dispatch<React.SetStateAction<number>>;

/**
 * Persisted extra monthly amount used for the “your plan” simulation (Strategy tab + dashboard chart).
 */
export function useStrategyExtraMonthly(): {
  extraMonthly: number;
  setExtraMonthly: SetExtra;
  hydrated: boolean;
} {
  const [extraMonthly, setExtraMonthlyState] = useState(DEFAULT_EXTRA);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (cancelled) return;
      if (raw != null) {
        const n = Number(raw);
        if (Number.isFinite(n)) {
          setExtraMonthlyState(clampExtra(n));
        }
      }
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setExtraMonthly = useCallback<SetExtra>((update) => {
    setExtraMonthlyState((prev) => {
      const next = typeof update === 'function' ? update(prev) : update;
      const v = clampExtra(next);
      void AsyncStorage.setItem(STORAGE_KEY, String(v));
      return v;
    });
  }, []);

  return { extraMonthly, setExtraMonthly, hydrated };
}
