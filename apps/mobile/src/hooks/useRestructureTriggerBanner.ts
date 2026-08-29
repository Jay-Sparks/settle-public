import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import {
  evaluateRestructureTrigger,
  RESTRUCTURE_TRIGGER_COOLDOWN_MS,
  type Debt,
  type EvaluateRestructureTriggerInput,
  type GetMonthlyProgressSummaryResponse,
  type RestructureTriggerResult,
} from '@debtwise/core';
import {
  getDashboardVisitCount,
  incrementDashboardVisitCount,
  readRestructureTriggerCooldowns,
  recordRestructureTriggerCooldown,
} from '../restructure/restructureTriggerStorage';

type Args = {
  userId: string | null;
  engineDebts: Debt[];
  monthlyProgress: GetMonthlyProgressSummaryResponse | null;
  detectedSpare: number | null;
  spareCashMonthly: number;
};

function buildEvaluateInput(
  engineDebts: Debt[],
  monthlyProgress: GetMonthlyProgressSummaryResponse | null,
  detectedSpare: number | null,
  spareCashMonthly: number
): EvaluateRestructureTriggerInput {
  return {
    debts: engineDebts,
    monthlyProgress: monthlyProgress?.available
      ? {
          available: monthlyProgress.available,
          hasComparablePriorMonth: monthlyProgress.hasComparablePriorMonth,
          debtReductionVsPrior: monthlyProgress.debtReductionVsPrior,
          currentTotalDebt: monthlyProgress.currentTotalDebt,
          estimatedInterestMonthly: monthlyProgress.estimatedInterestMonthly,
        }
      : null,
    spareCashDetected: detectedSpare,
    spareCashCommittedMonthly: spareCashMonthly,
  };
}

async function computeBanner(
  input: EvaluateRestructureTriggerInput,
  asOf: Date
): Promise<RestructureTriggerResult | null> {
  const visits = await getDashboardVisitCount();
  if (visits < 2) return null;
  const c = await readRestructureTriggerCooldowns();
  const raw = evaluateRestructureTrigger(input, asOf);
  if (!raw) return null;
  if (Date.now() - (c[raw.id] ?? 0) < RESTRUCTURE_TRIGGER_COOLDOWN_MS) {
    return null;
  }
  return raw;
}

/**
 * One restructure prompt: single priority trigger, first dashboard focus skipped,
 * 10-day cooldown after leaving the dashboard while the banner was showing (or after CTA).
 */
export function useRestructureTriggerBanner({
  userId,
  engineDebts,
  monthlyProgress,
  detectedSpare,
  spareCashMonthly,
}: Args): {
  banner: RestructureTriggerResult | null;
  onCtaPress: () => void;
} {
  const [banner, setBanner] = useState<RestructureTriggerResult | null>(null);
  const asOfRef = useRef<Date>(new Date());
  const shownOnThisFocusRef = useRef<RestructureTriggerResult['id'] | null>(
    null
  );
  const isFocused = useIsFocused();

  const latestRef = useRef({
    engineDebts,
    monthlyProgress,
    detectedSpare,
    spareCashMonthly,
  });
  latestRef.current = {
    engineDebts,
    monthlyProgress,
    detectedSpare,
    spareCashMonthly,
  };

  const depsKey = useMemo(
    () =>
      JSON.stringify({
        debts: engineDebts.map((d) => ({
          id: d.id,
          b: d.balance,
          apr: d.apr,
          std: d.standardApr,
          u: d.interestFreeUntil,
          m: d.minimumPayment,
        })),
        mp: monthlyProgress
          ? {
              a: monthlyProgress.available,
              h: monthlyProgress.hasComparablePriorMonth,
              r: monthlyProgress.debtReductionVsPrior,
              t: monthlyProgress.currentTotalDebt,
              e: monthlyProgress.estimatedInterestMonthly,
            }
          : null,
        sc: spareCashMonthly,
        ds: detectedSpare,
      }),
    [engineDebts, monthlyProgress, spareCashMonthly, detectedSpare]
  );

  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setBanner(null);
        shownOnThisFocusRef.current = null;
        return () => {};
      }

      shownOnThisFocusRef.current = null;
      let cancelled = false;

      void (async () => {
        await incrementDashboardVisitCount();
        if (cancelled) return;
        const { engineDebts: ed, monthlyProgress: mp, detectedSpare: ds, spareCashMonthly: sc } =
          latestRef.current;
        const input = buildEvaluateInput(ed, mp, ds, sc);
        const next = await computeBanner(input, asOfRef.current);
        if (cancelled) return;
        setBanner(next);
        shownOnThisFocusRef.current = next?.id ?? null;
      })();

      return () => {
        cancelled = true;
        const id = shownOnThisFocusRef.current;
        if (id) {
          void recordRestructureTriggerCooldown(id);
        }
        shownOnThisFocusRef.current = null;
      };
    }, [userId])
  );

  useEffect(() => {
    if (!userId || !isFocused) return;
    let cancelled = false;
    void (async () => {
      const { engineDebts: ed, monthlyProgress: mp, detectedSpare: ds, spareCashMonthly: sc } =
        latestRef.current;
      const input = buildEvaluateInput(ed, mp, ds, sc);
      const next = await computeBanner(input, asOfRef.current);
      if (cancelled) return;
      setBanner(next);
      shownOnThisFocusRef.current = next?.id ?? null;
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, isFocused, depsKey]);

  const onCtaPress = useCallback(() => {
    const id = banner?.id;
    if (id) {
      void recordRestructureTriggerCooldown(id);
    }
  }, [banner?.id]);

  return { banner, onCtaPress };
}
