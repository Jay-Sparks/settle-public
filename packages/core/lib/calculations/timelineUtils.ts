import type { Debt } from '../../types/debt';
import type { RepaymentPlan } from './strategy';

export type MonthlySnapshot = {
  month: number;
  totalBalance: number;
  debts: { id: string; balance: number }[];
};

function roundBalance(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildTimelineFromPlan(
  debts: Debt[],
  plan: RepaymentPlan
): MonthlySnapshot[] {
  const initial: MonthlySnapshot = {
    month: 0,
    totalBalance: roundBalance(
      debts.reduce((s, d) => s + Math.max(d.balance, 0), 0)
    ),
    debts: debts.map((d) => ({
      id: d.id,
      balance: Math.max(d.balance, 0),
    })),
  };

  if (plan.length === 0) {
    return [initial];
  }

  const timeline: MonthlySnapshot[] = [initial];

  for (let i = 0; i < plan.length; i++) {
    const monthPlan = plan[i];
    const byId = new Map(
      monthPlan.payments.map((p) => [p.debtId, p.remainingBalance])
    );
    const balances = debts.map((d) => ({
      id: d.id,
      balance: Math.max(0, byId.get(d.id) ?? 0),
    }));
    const total = roundBalance(
      balances.reduce((s, b) => s + b.balance, 0)
    );
    timeline.push({
      month: i + 1,
      totalBalance: total,
      debts: balances,
    });
  }

  return timeline;
}
