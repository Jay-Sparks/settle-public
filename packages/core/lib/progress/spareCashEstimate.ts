export type SpareCashConfidence = 'high' | 'medium' | 'low';

type DebtMinimumInput = {
  balance: number;
  minimumPayment: number;
};

export type SafeSpareCashEstimateResult = {
  rawSpareCash: number;
  /** Half of raw, capped at £300; null when raw ≤ 0 (feature hidden). */
  safeSpareCash: number | null;
  monthlyIncomeEstimate: number;
  monthlySpendEstimate: number;
  totalMinimumPayments: number;
  confidence: SpareCashConfidence;
  /** Short line for dashboard / modals — hedged language only. */
  headlineMessage: string;
  /** Always included for transparency. */
  caption: string;
};

const SAFE_BUFFER = 0.5;
const MAX_CAP_GBP = 300;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Sum contractual minimums for debts that still have a positive balance. */
export function sumMonthlyMinimumPayments(debts: DebtMinimumInput[]): number {
  let s = 0;
  for (const d of debts) {
    if (d.balance > 0.01) {
      s += Math.max(0, d.minimumPayment);
    }
  }
  return round2(s);
}

/**
 * Safe spare cash from bank window sums (same classification as
 * `analyzeObservedBankBehaviour`).
 *
 * Uses **monthly net on linked current/savings**: income minus non-debt outflows
 * minus debt payments already identified in the window — we do **not** subtract
 * contractual minimums again (that double-counted debt vs income).
 *
 * - Monthly figures: `(windowSum / windowDays) * 30`.
 * - `rawSpareCash` = that net; `safeSpareCash = clamp(raw * 0.5, 0, 300)` when raw > 0.
 */
export function computeSafeSpareCashEstimate(args: {
  incomeInWindow: number;
  spendingInWindow: number;
  /** Outflows matched to portfolio debts in the window (same as analysis). */
  debtPaymentsInWindow: number;
  windowDays: number;
  spendAccountTransactionsInWindow: number;
  /** Portfolio minimums (monthly) — shown for context only, not subtracted from raw. */
  totalMinimumPayments: number;
}): SafeSpareCashEstimateResult {
  const wd = Math.max(1, args.windowDays);
  const factor = 30 / wd;
  const monthlyIncome = args.incomeInWindow * factor;
  const monthlySpend = args.spendingInWindow * factor;
  const monthlyDebtPaid = args.debtPaymentsInWindow * factor;
  const raw = monthlyIncome - monthlySpend - monthlyDebtPaid;
  const rawRounded = round2(raw);

  const caption = 'Based on your recent spending';

  if (rawRounded <= 0) {
    return {
      rawSpareCash: rawRounded,
      safeSpareCash: null,
      monthlyIncomeEstimate: round2(monthlyIncome),
      monthlySpendEstimate: round2(monthlySpend),
      totalMinimumPayments: round2(args.totalMinimumPayments),
      confidence: 'low',
      headlineMessage:
        'We’re not seeing spare money build up on linked accounts after spending and the payments we can match to your debts. You can still set spare cash manually if you know you have room.',
      caption,
    };
  }

  const safeUncapped = raw * SAFE_BUFFER;
  const safe = Math.min(MAX_CAP_GBP, Math.max(0, round2(safeUncapped)));

  const tx = args.spendAccountTransactionsInWindow;
  let confidence: SpareCashConfidence = 'low';
  if (wd >= 28 && tx >= 18 && monthlyIncome >= 400) {
    confidence = 'high';
  } else if (wd >= 14 && tx >= 8) {
    confidence = 'medium';
  }

  const headlineMessage =
    confidence === 'high'
      ? 'Based on your recent spending, you likely have some room left over — we’ve applied a safety margin.'
      : confidence === 'medium'
        ? 'Based on your recent spending, you may have some room left over — amounts can vary month to month.'
        : 'Based on your recent spending, this is only a rough idea — we’ll refine it as we see more activity.';

  return {
    rawSpareCash: rawRounded,
    safeSpareCash: safe,
    monthlyIncomeEstimate: round2(monthlyIncome),
    monthlySpendEstimate: round2(monthlySpend),
    totalMinimumPayments: round2(args.totalMinimumPayments),
    confidence,
    headlineMessage,
    caption,
  };
}
