import AsyncStorage from '@react-native-async-storage/async-storage';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import type { StrategyGoal } from '@debtwise/core';

const STORAGE_KEY = '@debtwise/strategyGoal';

const DEFAULT_GOAL: StrategyGoal = 'reduce_time';

type SetGoal = React.Dispatch<React.SetStateAction<StrategyGoal>>;

function isGoal(s: string): s is StrategyGoal {
  return s === 'reduce_time' || s === 'reduce_payments';
}

/**
 * User preference for strategy insights and goal-aware extra-payment ordering in the model.
 */
export function useStrategyGoal(): {
  goal: StrategyGoal;
  setGoal: SetGoal;
  hydrated: boolean;
} {
  const [goal, setGoalState] = useState<StrategyGoal>(DEFAULT_GOAL);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (cancelled) return;
      if (raw != null && isGoal(raw)) {
        setGoalState(raw);
      }
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setGoal = useCallback<SetGoal>((update) => {
    setGoalState((prev) => {
      const next = typeof update === 'function' ? update(prev) : update;
      void AsyncStorage.setItem(STORAGE_KEY, next);
      return next;
    });
  }, []);

  return { goal, setGoal, hydrated };
}
