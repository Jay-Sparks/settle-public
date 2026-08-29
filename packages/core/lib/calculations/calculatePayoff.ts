import type { Debt } from '../../types/debt';
import type { RepaymentPlanOptions } from './strategy';
import { calculateRepaymentPlan, REPAYMENT_SIMULATION_MAX_MONTHS } from './strategy';
import {
  applyInterestSanityCap,
  planHitSimulatedCap,
  totalInterestFromPlan,
  totalTransferFeesFromPlan,
} from './scenarioComparison';
import { buildTimelineFromPlan } from './timelineUtils';

export type { MonthlySnapshot } from './timelineUtils';

export type CalculatePayoffOptions = RepaymentPlanOptions & {
  /** Passive roundup amount (added to extra monthly for the same engine as scenarios). */
  roundupsMonthly?: number;
  /** User-committed spare cash per month (e.g. from bank surplus) added on top of planned extra. */
  spareCashMonthly?: number;
};

export type PayoffResult = {
  monthsToPayoff: number;
  totalInterest: number;
  timeline: import('./timelineUtils').MonthlySnapshot[];
  /** True when the plan hit the month cap with balances still remaining. */
  veryLongRepaymentPeriod?: boolean;
};

function assertValidNumber(label: string, v: number): void {
  if (!Number.isFinite(v)) {
    throw new Error(`${label} must be a finite number`);
  }
}

/**
 * High-level payoff projection: same month-by-month engine as strategy scenarios
 * (all debts together, avalanche ordering, illustrative model).
 * Invalid inputs throw — callers should validate user-facing data first.
 */
export function calculatePayoff(
  debts: Debt[],
  extraMonthly: number,
  planOptions?: CalculatePayoffOptions
): PayoffResult {
  assertValidNumber('extraMonthly', extraMonthly);
  if (extraMonthly < 0) {
    throw new Error('extraMonthly must be non-negative');
  }

  const roundups = Math.max(0, planOptions?.roundupsMonthly ?? 0);
  const spareCash = Math.max(0, planOptions?.spareCashMonthly ?? 0);
  const totalExtra = Math.max(0, extraMonthly) + roundups + spareCash;

  for (const d of debts) {
    assertValidNumber(`${d.id} balance`, d.balance);
    assertValidNumber(`${d.id} apr`, d.apr);
    assertValidNumber(`${d.id} minimumPayment`, d.minimumPayment);
    if (d.balance < 0) throw new Error(`Debt ${d.id}: balance cannot be negative`);
    if (d.apr < 0) throw new Error(`Debt ${d.id}: APR cannot be negative`);
    if (d.minimumPayment < 0) {
      throw new Error(`Debt ${d.id}: minimum payment cannot be negative`);
    }
  }

  const {
    roundupsMonthly: _omitRoundups,
    spareCashMonthly: _omitSpare,
    ...planOpts
  } = planOptions ?? {};
  const plan = calculateRepaymentPlan(
    {
      debts,
      extraMonthlyPayment: totalExtra,
      strategy: 'avalanche',
    },
    planOpts
  );

  const principal = debts.reduce((s, d) => s + Math.max(0, d.balance), 0);
  const rawCost =
    totalInterestFromPlan(plan) + totalTransferFeesFromPlan(plan);
  const totalInterest = applyInterestSanityCap(rawCost, principal);
  const veryLong = planHitSimulatedCap(plan, REPAYMENT_SIMULATION_MAX_MONTHS);

  return {
    monthsToPayoff: plan.length,
    totalInterest,
    timeline: buildTimelineFromPlan(debts, plan),
    veryLongRepaymentPeriod: veryLong ? true : undefined,
  };
}
