import AsyncStorage from '@react-native-async-storage/async-storage';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = '@settle/spareCashMonthly';

const DEFAULT = 0;

function clampSpare(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT;
  const r = Math.round(n / 5) * 5;
  return Math.max(0, Math.min(500, r));
}

type SetSpare = React.Dispatch<React.SetStateAction<number>>;

/**
 * Spare cash the user commits toward debt each month (unified with planned overpay + roundups in payoff).
 */
export function useSpareCashMonthly(): {
  spareCashMonthly: number;
  setSpareCashMonthly: SetSpare;
  hydrated: boolean;
} {
  const [spareCashMonthly, setSpareCashMonthlyState] = useState(DEFAULT);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (cancelled) return;
      if (raw != null) {
        const n = Number(raw);
        if (Number.isFinite(n)) {
          setSpareCashMonthlyState(clampSpare(n));
        }
      }
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setSpareCashMonthly = useCallback<SetSpare>((update) => {
    setSpareCashMonthlyState((prev) => {
      const next = typeof update === 'function' ? update(prev) : update;
      const v = clampSpare(next);
      void AsyncStorage.setItem(STORAGE_KEY, String(v));
      return v;
    });
  }, []);

  return { spareCashMonthly, setSpareCashMonthly, hydrated };
}
