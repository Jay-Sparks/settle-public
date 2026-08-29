import type { CandidateDebt, PortfolioDashboardStats } from '@debtwise/core';
import { effectiveAprForDebt } from '@debtwise/core';

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Same logic as DashboardScreen — used when API dashboard is missing (e.g. demo fallback). */
export function deriveLocalDashboard(
  debts: CandidateDebt[]
): PortfolioDashboardStats {
  const asOf = new Date();
  const totalDebtOutstanding = roundMoney(
    debts.reduce((s, d) => s + Math.max(d.balance, 0), 0)
  );
  const totalMinimumMonthly = roundMoney(
    debts.reduce((s, d) => s + Math.max(d.minimumPayment, 0), 0)
  );
  let weightedApr = 0;
  let balanceWeight = 0;
  for (const d of debts) {
    const b = Math.max(d.balance, 0);
    weightedApr += b * effectiveAprForDebt(d, asOf);
    balanceWeight += b;
  }
  const averageAprPercent =
    balanceWeight > 0 ? roundMoney(weightedApr / balanceWeight) : 0;
  return {
    totalDebtOutstanding,
    totalMinimumMonthly,
    averageAprPercent,
    debtCount: debts.length,
    interestSavedEstimate: 0,
  };
}
