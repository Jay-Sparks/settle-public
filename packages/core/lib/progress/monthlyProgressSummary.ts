import type { ObservedProgressHistoryEntry } from './observedProgress';

export type MonthlyProgressAnalysisInput = {
  debtPaymentsInWindow: number;
  surplusInWindow: number | null;
  debtPaymentRows: Array<{
    overpaymentDetected: boolean;
    overpaymentAmount: number;
    amount: number;
  }>;
} | null;

export type MonthlyProgressSnapshot = {
  /** Calendar month label for UI, e.g. April 2026 */
  monthLabel: string;
  /** Positive = fewer months to payoff vs prior month snapshot */
  monthsDeltaVsPriorMonth: number;
  /** Estimated debt reduction since prior stored snapshot (positive = balance went down). Null if unknown. */
  debtReductionVsPrior: number | null;
  currentTotalDebt: number;
  priorTotalDebtForChart: number | null;
  overpaymentDetected: boolean;
  overpaymentTotalAmount: number;
  surplusDetected: number | null;
  debtPaymentsInWindow: number;
  /** Illustrative: rough monthly interest if balances stayed flat at current APRs */
  estimatedInterestMonthlyOnBalances: number;
  hasComparablePriorMonth: boolean;
};

function monthKeysSortedUnique(
  history: ObservedProgressHistoryEntry[]
): string[] {
  const byMonth = new Map<string, ObservedProgressHistoryEntry>();
  const sorted = [...history].sort((a, b) => a.at.localeCompare(b.at));
  for (const h of sorted) {
    byMonth.set(h.monthKey, h);
  }
  return [...byMonth.keys()].sort();
}

function formatMonthLabel(monthKey: string, locale?: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString(locale ?? 'en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Builds a lightweight snapshot for the monthly progress UI from persisted history + live portfolio + optional OB analysis.
 */
export function buildMonthlyProgressSnapshot(args: {
  now: Date;
  currentTotalDebt: number;
  currentMonthsToPayoff: number;
  history: ObservedProgressHistoryEntry[];
  analysis: MonthlyProgressAnalysisInput;
  estimatedInterestMonthlyOnBalances: number;
  locale?: string;
}): MonthlyProgressSnapshot {
  const {
    now,
    currentTotalDebt,
    currentMonthsToPayoff,
    history,
    analysis,
    estimatedInterestMonthlyOnBalances,
    locale,
  } = args;

  const mk = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const monthLabel = formatMonthLabel(mk, locale);

  const keys = monthKeysSortedUnique(history);
  const byMonth = new Map<string, ObservedProgressHistoryEntry>();
  const sorted = [...history].sort((a, b) => a.at.localeCompare(b.at));
  for (const h of sorted) {
    byMonth.set(h.monthKey, h);
  }

  const prevKey = keys.length >= 2 ? keys[keys.length - 2]! : null;
  const prev = prevKey ? byMonth.get(prevKey) ?? null : null;
  const currKey = keys.length >= 1 ? keys[keys.length - 1]! : null;
  const curr = currKey ? byMonth.get(currKey) ?? null : null;

  const hasComparablePriorMonth = prev != null;

  let monthsDeltaVsPriorMonth = 0;
  if (prev) {
    monthsDeltaVsPriorMonth = Math.floor(
      prev.monthsToPayoff - currentMonthsToPayoff
    );
  }

  let priorDebtForBalance: number | null = null;
  if (prev?.totalDebtOutstanding != null) {
    priorDebtForBalance = prev.totalDebtOutstanding;
  } else if (curr?.totalDebtOutstanding != null) {
    priorDebtForBalance = curr.totalDebtOutstanding;
  }

  let debtReductionVsPrior: number | null = null;
  if (priorDebtForBalance != null) {
    debtReductionVsPrior =
      Math.round((priorDebtForBalance - currentTotalDebt) * 100) / 100;
  }

  let priorTotalDebtForChart: number | null = null;
  if (prev?.totalDebtOutstanding != null) {
    priorTotalDebtForChart = prev.totalDebtOutstanding;
  } else if (curr?.totalDebtOutstanding != null) {
    priorTotalDebtForChart = curr.totalDebtOutstanding;
  } else {
    priorTotalDebtForChart = null;
  }

  const debtPaymentsInWindow = analysis?.debtPaymentsInWindow ?? 0;
  const surplusDetected = analysis?.surplusInWindow ?? null;

  let overpaymentTotalAmount = 0;
  let overpaymentDetected = false;
  if (analysis?.debtPaymentRows) {
    for (const r of analysis.debtPaymentRows) {
      if (r.overpaymentDetected && r.overpaymentAmount > 0) {
        overpaymentDetected = true;
        overpaymentTotalAmount += r.overpaymentAmount;
      }
    }
    overpaymentTotalAmount =
      Math.round(overpaymentTotalAmount * 100) / 100;
  }

  return {
    monthLabel,
    monthsDeltaVsPriorMonth,
    debtReductionVsPrior,
    currentTotalDebt: Math.round(currentTotalDebt * 100) / 100,
    priorTotalDebtForChart,
    overpaymentDetected,
    overpaymentTotalAmount,
    surplusDetected,
    debtPaymentsInWindow:
      Math.round(debtPaymentsInWindow * 100) / 100,
    estimatedInterestMonthlyOnBalances:
      Math.round(estimatedInterestMonthlyOnBalances * 100) / 100,
    hasComparablePriorMonth,
  };
}
