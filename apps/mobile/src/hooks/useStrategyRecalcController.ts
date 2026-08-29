import { useCallback, useEffect, useRef, useState } from 'react';
import type { MonthlySnapshot } from '@debtwise/core';

export type StrategyRecalcReason =
  | 'scenario'
  | 'overpay'
  | 'roundups'
  | 'goal'
  | 'debts'
  | 'overpay_date'
  | 'balance_type'
  | 'generic';

const DURATION_MS = 380;
const UPDATING_MS = 110;

function confirmCopy(reason: StrategyRecalcReason): string {
  switch (reason) {
    case 'balance_type':
      return '✓ Card balance type updated — plan refreshed';
    case 'scenario':
      return '✓ Updated scenario comparison';
    case 'overpay':
      return '✓ Updated extra payment';
    case 'roundups':
      return '✓ Roundups setting updated';
    case 'goal':
      return '✓ Updated your goal';
    case 'overpay_date':
      return '✓ Overpayment start date updated';
    case 'debts':
      return '✓ Plan updated from your debts';
    default:
      return '✓ Updated based on your input';
  }
}

export function useStrategyRecalcController(args: {
  recalcSig: string;
  baselineTimeline: MonthlySnapshot[];
  selectedTimeline: MonthlySnapshot[];
  /** First paint skips animation */
  enabled?: boolean;
}) {
  const {
    recalcSig,
    baselineTimeline,
    selectedTimeline,
    enabled = true,
  } = args;

  const prevSigRef = useRef<string | null>(null);
  const prevTimelinesRef = useRef<{
    baseline: MonthlySnapshot[];
    selected: MonthlySnapshot[];
  } | null>(null);
  const latestTimelinesRef = useRef({
    baseline: baselineTimeline,
    selected: selectedTimeline,
  });
  latestTimelinesRef.current = {
    baseline: baselineTimeline,
    selected: selectedTimeline,
  };

  const reasonRef = useRef<StrategyRecalcReason>('generic');
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const [blendT, setBlendT] = useState(1);
  const [blendFrom, setBlendFrom] = useState<{
    baseline: MonthlySnapshot[];
    selected: MonthlySnapshot[];
  } | null>(null);
  const [showUpdating, setShowUpdating] = useState(false);
  const [confirm, setConfirm] = useState<{
    message: string;
    token: number;
  } | null>(null);

  const setRecalcReason = useCallback((r: StrategyRecalcReason) => {
    reasonRef.current = r;
  }, []);

  const clearConfirm = useCallback(() => {
    setConfirm(null);
  }, []);

  useEffect(() => {
    if (!enabled) {
      prevSigRef.current = recalcSig;
      prevTimelinesRef.current = {
        baseline: baselineTimeline,
        selected: selectedTimeline,
      };
      setBlendT(1);
      setBlendFrom(null);
      return;
    }

    if (prevSigRef.current === null) {
      prevSigRef.current = recalcSig;
      prevTimelinesRef.current = {
        baseline: baselineTimeline,
        selected: selectedTimeline,
      };
      setBlendT(1);
      setBlendFrom(null);
      return;
    }

    if (prevSigRef.current === recalcSig) {
      return;
    }

    const from = prevTimelinesRef.current;
    const to = latestTimelinesRef.current;
    prevSigRef.current = recalcSig;
    prevTimelinesRef.current = {
      baseline: to.baseline,
      selected: to.selected,
    };

    if (!from) {
      setBlendT(1);
      setBlendFrom(null);
      return;
    }

    const reason = reasonRef.current;
    reasonRef.current = 'generic';

    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    setConfirm(null);
    setShowUpdating(true);
    setBlendFrom({
      baseline: from.baseline,
      selected: from.selected,
    });
    setBlendT(0);

    const t0 = setTimeout(() => {
      setShowUpdating(false);
      const start = Date.now();

      const tick = () => {
        const u = Math.min(1, (Date.now() - start) / DURATION_MS);
        setBlendT(u);
        if (u < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          rafRef.current = null;
          setBlendT(1);
          setBlendFrom(null);
          setConfirm({
            message: confirmCopy(reason),
            token: Date.now(),
          });
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    }, UPDATING_MS);
    timersRef.current.push(t0);

    return () => {
      for (const tm of timersRef.current) clearTimeout(tm);
      timersRef.current = [];
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [recalcSig, enabled]);

  const chartBlend =
    blendFrom && blendT < 1
      ? {
          fromBaseline: blendFrom.baseline,
          fromSelected: blendFrom.selected,
          toBaseline: baselineTimeline,
          toSelected: selectedTimeline,
          t: blendT,
        }
      : undefined;

  return {
    chartBlend,
    blendT,
    showUpdating,
    confirm,
    clearConfirm,
    setRecalcReason,
  };
}
