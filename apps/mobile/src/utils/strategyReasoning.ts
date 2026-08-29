import type { CandidateDebt, StrategyGoal } from '@debtwise/core';
import { effectiveAprForDebt } from '@debtwise/core';

/**
 * Produces concrete, debt-specific reasoning for "Your current approach".
 *
 * The panel review flagged that the dashboard told the user the *name* of
 * the strategy without showing *which of their debts it actually prioritises
 * right now*. This utility returns a small structured payload the dashboard
 * expands behind "Why this approach?" so the user can see which debt the
 * strategy targets first and why.
 *
 * It is deliberately pure — no network, no state — so the dashboard can
 * memoise it cheaply.
 */

export type StrategyReasoningPoint = {
  headline: string;
  body: string;
};

export function buildStrategyReasoning(args: {
  debts: CandidateDebt[];
  strategyGoal: StrategyGoal;
}): StrategyReasoningPoint[] {
  const { debts, strategyGoal } = args;
  const active = debts.filter((d) => d.balance > 0);
  if (active.length === 0) return [];

  const now = new Date();
  const withApr = active.map((d) => ({
    debt: d,
    apr: effectiveAprForDebt(d, now),
  }));

  const points: StrategyReasoningPoint[] = [];

  if (strategyGoal === 'reduce_payments') {
    const smallest = [...withApr].sort(
      (a, b) => a.debt.balance - b.debt.balance
    )[0];
    points.push({
      headline: 'Targeted first (smallest-balance focus)',
      body: `${smallest.debt.name} — £${Math.round(
        smallest.debt.balance
      ).toLocaleString('en-GB')} at ~${smallest.apr.toFixed(
        1
      )}% APR. Clearing it first frees up its monthly minimum to push at the next debt.`,
    });
    if (withApr.length > 1) {
      points.push({
        headline: 'Why this ordering (snowball)',
        body: 'Clearing a small balance quickly gives an early win and reduces the number of minimums you’re juggling each month, even if another debt technically costs more in interest.',
      });
    }
  } else {
    const highest = [...withApr].sort((a, b) => b.apr - a.apr)[0];
    points.push({
      headline: 'Targeted first (highest-APR focus)',
      body: `${highest.debt.name} — £${Math.round(
        highest.debt.balance
      ).toLocaleString('en-GB')} at ~${highest.apr.toFixed(
        1
      )}% APR. Extra payments against this debt save the most interest per £.`,
    });
    if (withApr.length > 1) {
      points.push({
        headline: 'Why this ordering (avalanche)',
        body: 'Paying the highest-APR debt first minimises total interest, even though it may not clear first. You can switch to smallest-balance in Strategy if momentum matters more to you than pure cost.',
      });
    }
  }

  const negativeSurplus = withApr.filter((x) => {
    const monthlyInterest = (x.debt.balance * (x.apr / 100)) / 12;
    return x.debt.minimumPayment <= monthlyInterest + 5;
  });
  if (negativeSurplus.length > 0) {
    const names = negativeSurplus.map((n) => n.debt.name).join(', ');
    points.push({
      headline: 'Watch: minimum barely covers interest',
      body: `On ${names}, the minimum is close to the monthly interest. At this pace the balance hardly moves — Strategy shows what a small extra payment changes.`,
    });
  }

  return points;
}
