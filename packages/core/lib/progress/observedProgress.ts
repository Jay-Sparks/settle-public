import type { BankAccount, BankTransaction } from '../../domain/banking';
import type { Debt } from '../../types/debt';
import { calculatePayoff } from '../calculations/calculatePayoff';
import { suggestPaymentsFromTransactions } from '../debt/paymentSignals';
import type { StrategyGoal } from '../calculations/strategyGoals';

const DEFAULT_WINDOW_DAYS = 30;
const SURPLUS_THRESHOLD_GBP = 50;
/** Treat as observed bank usage for delight eligibility */
const MIN_TX_FOR_OBSERVED = 4;
const OVERPAY_MIN_GBP = 5;
const OVERPAY_MIN_RATIO = 0.08;
const MONTHS_IMPROVED_MIN = 1;

export type ObservedPortfolioDebtRef = {
  id: string;
  name: string;
  minimumPayment: number;
  providerName?: string | null;
};

/** Full debt row for payoff projection (same shape as persisted portfolio). */
export type ObservedEngineDebtInput = {
  id: string;
  name: string;
  balance: number;
  apr: number;
  minimumPayment: number;
  type: 'loan' | 'credit_card' | 'bnpl';
  providerName?: string | null;
  remainingTermMonths?: number;
  interestFreeUntil?: string;
  promotionalApr?: number;
  standardApr?: number;
  overpaymentAllowed?: boolean;
  overpaymentEffect?: Debt['overpaymentEffect'];
  overpaymentFeePercent?: number;
  earlyRepaymentCharge?: number;
  balanceTransferFeePercent?: number;
  minimumPaymentPercent?: number;
  balanceTransferPromoMonths?: number;
  balanceTransferDurationMonths?: number;
  creditCardBalanceKind?: Debt['creditCardBalanceKind'];
};

export function mapObservedDebtInputToEngineDebt(
  c: ObservedEngineDebtInput
): Debt {
  return {
    id: c.id,
    name: c.name,
    balance: c.balance,
    apr: c.apr,
    minimumPayment: c.minimumPayment,
    type: c.type,
    remainingTermMonths: c.remainingTermMonths,
    interestFreeUntil: c.interestFreeUntil,
    promotionalApr: c.promotionalApr,
    standardApr: c.standardApr,
    overpaymentAllowed: c.overpaymentAllowed,
    overpaymentEffect: c.overpaymentEffect,
    overpaymentFeePercent: c.overpaymentFeePercent,
    earlyRepaymentCharge: c.earlyRepaymentCharge,
    balanceTransferFeePercent: c.balanceTransferFeePercent,
    minimumPaymentPercent: c.minimumPaymentPercent,
    balanceTransferPromoMonths:
      c.balanceTransferPromoMonths ?? c.balanceTransferDurationMonths,
    balanceTransferDurationMonths: c.balanceTransferDurationMonths,
    creditCardBalanceKind: c.creditCardBalanceKind,
  };
}

function overpaymentBufferAboveMinimum(minimumPayment: number): number {
  return Math.max(OVERPAY_MIN_GBP, minimumPayment * OVERPAY_MIN_RATIO);
}

function parseTs(ts: string): number {
  const ms = Date.parse(ts);
  return Number.isNaN(ms) ? 0 : ms;
}

function isSpendAccountType(t: BankAccount['type']): boolean {
  return t === 'current' || t === 'savings';
}

/**
 * Classify transactions over a rolling window: income (inflow on current/savings),
 * spending (outbound on current/savings not matched as debt payment), debt payments.
 */
export function analyzeObservedBankBehaviour(args: {
  accounts: BankAccount[];
  transactions: BankTransaction[];
  portfolioDebts: ObservedPortfolioDebtRef[];
  windowDays?: number;
}): {
  windowDays: number;
  /** Sum of positive inflows on current/savings in window */
  incomeInWindow: number;
  /** Sum of absolute outflows on current/savings not classified as debt payment */
  spendingInWindow: number;
  /** Sum of absolute outflows matched to portfolio debts */
  debtPaymentsInWindow: number;
  /** In-window transactions on current/savings (confidence / activity signal) */
  spendAccountTransactionsInWindow: number;
  surplusInWindow: number | null;
  hasObservedBankActivity: boolean;
  debtPaymentRows: Array<{
    debtId: string;
    debtName: string;
    amount: number;
    paidAt: string;
    minimumPayment: number;
    overpaymentDetected: boolean;
    overpaymentAmount: number;
  }>;
} {
  const windowDays = args.windowDays ?? DEFAULT_WINDOW_DAYS;
  const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
  const typeById = new Map(
    args.accounts.map((a) => [a.id, a.type] as const)
  );

  const inWindow = args.transactions.filter(
    (t) => parseTs(t.timestamp) >= cutoff
  );

  const suggested = suggestPaymentsFromTransactions({
    transactions: inWindow,
    portfolioDebts: args.portfolioDebts,
    withinDays: windowDays,
  });

  const minByDebtId = new Map(
    args.portfolioDebts.map((d) => [d.id, d.minimumPayment] as const)
  );

  let incomeInWindow = 0;
  let spendingInWindow = 0;
  let debtPaymentsInWindow = 0;
  let spendAccountTransactionsInWindow = 0;

  for (const tx of inWindow) {
    const accType = typeById.get(tx.bankAccountId);
    if (!accType || !isSpendAccountType(accType)) continue;

    spendAccountTransactionsInWindow += 1;

    if (tx.amount > 0) {
      incomeInWindow += tx.amount;
      continue;
    }

    const amt = Math.abs(tx.amount);
    const matched = suggested.find(
      (s) =>
        s.paidAt.slice(0, 16) === tx.timestamp.slice(0, 16) &&
        Math.round(s.amount * 100) === Math.round(amt * 100)
    );
    if (matched) {
      debtPaymentsInWindow += amt;
      continue;
    }

    const fuzzy = suggested.some(
      (s) =>
        Math.abs(parseTs(s.paidAt) - parseTs(tx.timestamp)) < 120000 &&
        Math.abs(s.amount - amt) < 0.02
    );
    if (fuzzy) {
      debtPaymentsInWindow += amt;
      continue;
    }

    spendingInWindow += amt;
  }

  const debtPaymentRows = suggested.map((s) => {
    const minP = minByDebtId.get(s.debtId) ?? 0;
    const buffer = overpaymentBufferAboveMinimum(minP);
    const over = s.amount > minP + buffer;
    return {
      debtId: s.debtId,
      debtName: s.debtName,
      amount: s.amount,
      paidAt: s.paidAt,
      minimumPayment: minP,
      overpaymentDetected: over,
      overpaymentAmount: over ? Math.round((s.amount - minP) * 100) / 100 : 0,
    };
  });

  const rawSurplus =
    incomeInWindow - spendingInWindow - debtPaymentsInWindow;
  const surplusInWindow =
    rawSurplus > SURPLUS_THRESHOLD_GBP
      ? Math.round(rawSurplus * 100) / 100
      : null;

  const hasObservedBankActivity =
    args.transactions.length >= MIN_TX_FOR_OBSERVED;

  return {
    windowDays,
    incomeInWindow: Math.round(incomeInWindow * 100) / 100,
    spendingInWindow: Math.round(spendingInWindow * 100) / 100,
    debtPaymentsInWindow: Math.round(debtPaymentsInWindow * 100) / 100,
    spendAccountTransactionsInWindow,
    surplusInWindow,
    hasObservedBankActivity,
    debtPaymentRows,
  };
}

export function buildDebtStructureFingerprint(
  debts: ObservedEngineDebtInput[]
): string {
  return [...debts]
    .map(
      (d) =>
        `${d.id}:${d.minimumPayment}:${d.apr}:${d.type}:${d.remainingTermMonths ?? ''}`
    )
    .sort()
    .join('|');
}

export function buildBalanceFingerprint(debts: ObservedEngineDebtInput[]): string {
  return [...debts]
    .map((d) => `${d.id}:${Math.round(Math.max(0, d.balance) * 100)}`)
    .sort()
    .join('|');
}

export type ObservedProgressHistoryEntry = {
  at: string;
  monthKey: string;
  /** Total portfolio debt when this snapshot was written (for month-over-month charts). */
  totalDebtOutstanding?: number;
  incomeInWindow: number;
  spendingInWindow: number;
  debtPaymentsInWindow: number;
  surplusInWindow: number | null;
  monthsToPayoff: number;
};

export type ObservedProgressPersistedState = {
  structureFingerprint: string;
  lastMonthsToPayoff: number;
  lastBalanceFingerprint: string;
  history: ObservedProgressHistoryEntry[];
  shownDelightKeys: string[];
};

const MAX_HISTORY = 36;
const MAX_SHOWN_KEYS = 40;

export type ObservedProgressEvaluationResult = {
  state: ObservedProgressPersistedState;
  analysis: ReturnType<typeof analyzeObservedBankBehaviour>;
  monthsImproved: number;
  surplusDetected: number | null;
  overpaymentHits: Array<{
    debtId: string;
    debtName: string;
    overpaymentAmount: number;
    paidAt: string;
  }>;
  /** Subtle, earned-only copy; null when nothing to celebrate or not eligible */
  bannerTitle: string | null;
  bannerSubtitle: string | null;
  delightKeyUsed: string | null;
};

function monthKeyFromDate(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Single evaluation pass: pure analysis + deterministic state transition + one banner max.
 * Call only with real Open Banking transactions (not simulated/demo fabrications).
 */
export function evaluateObservedProgress(args: {
  now: Date;
  accounts: BankAccount[];
  transactions: BankTransaction[];
  portfolioDebts: ObservedEngineDebtInput[];
  strategyGoal?: StrategyGoal;
  previousState: ObservedProgressPersistedState | null;
  /** When false, skip delight banners (e.g. no bank snapshot) but still seed state */
  allowDelight: boolean;
}): ObservedProgressEvaluationResult {
  const strategyGoal = args.strategyGoal ?? 'reduce_time';
  const mk = monthKeyFromDate(args.now);

  const refs: ObservedPortfolioDebtRef[] = args.portfolioDebts.map((d) => ({
    id: d.id,
    name: d.name,
    minimumPayment: d.minimumPayment,
    providerName: d.providerName ?? null,
  }));

  const analysis = analyzeObservedBankBehaviour({
    accounts: args.accounts,
    transactions: args.transactions,
    portfolioDebts: refs,
  });

  const engineDebts = args.portfolioDebts.map(mapObservedDebtInputToEngineDebt);
  let payoff;
  try {
    payoff = calculatePayoff(engineDebts, 0, { strategyGoal });
  } catch {
    payoff = { monthsToPayoff: 0, totalInterest: 0, timeline: [] };
  }

  const structureFp = buildDebtStructureFingerprint(args.portfolioDebts);
  const balanceFp = buildBalanceFingerprint(args.portfolioDebts);
  const prev = args.previousState;

  let monthsImproved = 0;
  if (
    prev &&
    prev.structureFingerprint === structureFp &&
    Number.isFinite(prev.lastMonthsToPayoff)
  ) {
    monthsImproved = Math.max(
      0,
      Math.floor(prev.lastMonthsToPayoff - payoff.monthsToPayoff)
    );
  }

  const hadDebtSignal =
    analysis.debtPaymentsInWindow >= 5 ||
    analysis.debtPaymentRows.length > 0;

  const observedEligible =
    args.allowDelight &&
    analysis.hasObservedBankActivity &&
    hadDebtSignal;

  const overpaymentHits = analysis.debtPaymentRows
    .filter((r) => r.overpaymentDetected)
    .map((r) => ({
      debtId: r.debtId,
      debtName: r.debtName,
      overpaymentAmount: r.overpaymentAmount,
      paidAt: r.paidAt,
    }));

  const shown = [...(prev?.shownDelightKeys ?? [])];
  const trimShown = () => {
    while (shown.length > MAX_SHOWN_KEYS) shown.shift();
  };

  let bannerTitle: string | null = null;
  let bannerSubtitle: string | null = null;
  let delightKeyUsed: string | null = null;

  if (observedEligible) {
    if (
      monthsImproved >= MONTHS_IMPROVED_MIN &&
      payoff.veryLongRepaymentPeriod !== true
    ) {
      const key = `months-${mk}-${monthsImproved}`;
      if (!shown.includes(key)) {
        bannerTitle =
          monthsImproved === 1
            ? "You're now about 1 month closer to being debt free"
            : `You're now about ${monthsImproved} months closer to being debt free`;
        bannerSubtitle = 'Based on your recent bank activity in this app.';
        delightKeyUsed = key;
        shown.push(key);
        trimShown();
      }
    }

    if (!bannerTitle && overpaymentHits.length > 0) {
      const first = overpaymentHits[0]!;
      const key = `overpay-${first.debtId}-${first.paidAt.slice(0, 10)}`;
      if (!shown.includes(key)) {
        const short =
          first.debtName.length > 28
            ? `${first.debtName.slice(0, 25)}…`
            : first.debtName;
        bannerTitle = `Nice — you paid above the minimum on ${short}`;
        bannerSubtitle = 'Spotted from your connected account activity.';
        delightKeyUsed = key;
        shown.push(key);
        trimShown();
      }
    }
  }

  const totalDebtOutstanding =
    Math.round(
      args.portfolioDebts.reduce(
        (s, d) => s + Math.max(0, d.balance),
        0
      ) * 100
    ) / 100;

  const history = [...(prev?.history ?? [])];
  const entry: ObservedProgressHistoryEntry = {
    at: args.now.toISOString(),
    monthKey: mk,
    totalDebtOutstanding,
    incomeInWindow: analysis.incomeInWindow,
    spendingInWindow: analysis.spendingInWindow,
    debtPaymentsInWindow: analysis.debtPaymentsInWindow,
    surplusInWindow: analysis.surplusInWindow,
    monthsToPayoff: payoff.monthsToPayoff,
  };
  while (
    history.length > 0 &&
    history[history.length - 1]!.monthKey === mk
  ) {
    history.pop();
  }
  history.push(entry);
  while (history.length > MAX_HISTORY) history.shift();

  const state: ObservedProgressPersistedState = {
    structureFingerprint: structureFp,
    lastMonthsToPayoff: payoff.monthsToPayoff,
    lastBalanceFingerprint: balanceFp,
    history,
    shownDelightKeys: shown,
  };

  return {
    state,
    analysis,
    monthsImproved,
    surplusDetected: analysis.surplusInWindow,
    overpaymentHits,
    bannerTitle,
    bannerSubtitle,
    delightKeyUsed,
  };
}
