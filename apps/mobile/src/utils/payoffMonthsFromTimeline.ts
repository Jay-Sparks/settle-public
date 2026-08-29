import type { MonthlySnapshot } from '@debtwise/core';

/**
 * Months when an individual debt first crosses to ~zero (from the per-debt series in snapshots).
 */
export function payoffMonthsWhenIndividualDebtsReachZero(
  timeline: MonthlySnapshot[]
): number[] {
  if (timeline.length < 2) return [];
  const ids = timeline[0].debts.map((d) => d.id);
  const months = new Set<number>();
  for (const id of ids) {
    let prev = timeline[0].debts.find((d) => d.id === id)?.balance ?? 0;
    for (let i = 1; i < timeline.length; i++) {
      const b = timeline[i].debts.find((d) => d.id === id)?.balance ?? 0;
      if (prev > 0.5 && b <= 0.5) {
        months.add(timeline[i].month);
      }
      prev = b;
    }
  }
  return [...months].sort((a, b) => a - b);
}
