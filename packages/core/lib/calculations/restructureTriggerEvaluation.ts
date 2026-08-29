import type { Debt } from '../../types/debt';
import { effectiveAprForDebt } from './effectiveApr';

const EPS = 0.01;

/** Priority order: first matching id wins (see spec). */
export const RESTRUCTURE_TRIGGER_PRIORITY = [
  'zero_pct_expiry',
  'plateau',
  'interest_pain',
  'spare_cash',
] as const;

export type RestructureTriggerId = (typeof RESTRUCTURE_TRIGGER_PRIORITY)[number];

export type RestructureMonthlyProgressInput = {
  available: boolean;
  hasComparablePriorMonth: boolean;
  debtReductionVsPrior: number | null;
  currentTotalDebt: number;
  estimatedInterestMonthly: number;
};

export type EvaluateRestructureTriggerInput = {
  debts: Debt[];
  /** Subset of monthly progress API; null if not loaded. */
  monthlyProgress: RestructureMonthlyProgressInput | null;
  /** Bank-derived safe spare cash (monthly), if any. */
  spareCashDetected: number | null;
  /** User-committed spare cash in the payoff model. */
  spareCashCommittedMonthly: number;
};

export type RestructureTriggerResult = {
  id: RestructureTriggerId;
  /** Short dashboard title */
  headline: string;
  /** Supportive one–two sentence body */
  body: string;
};

export const RESTRUCTURE_TRIGGER_CTA_LABEL =
  'See ways to reduce your interest' as const;

/** Cooldown hint for clients (ms). Spec: 7–14 days; use 10. */
export const RESTRUCTURE_TRIGGER_COOLDOWN_MS = 10 * 24 * 60 * 60 * 1000;

const EXPIRY_WINDOW_DAYS = 90;
const MIN_DEBT_FOR_TRIGGERS = 350;
const SPARE_CASH_THRESHOLD = 20;

function totalPrincipal(debts: Debt[]): number {
  return debts.reduce((s, d) => s + Math.max(0, d.balance), 0);
}

function sumMinimums(debts: Debt[]): number {
  return debts.reduce((s, d) => s + Math.max(0, d.minimumPayment), 0);
}

/** APR for “pain” messaging: revert rate on cards when known. */
function aprForPain(d: Debt): number {
  if (d.type === 'credit_card' && d.standardApr != null) {
    return Math.max(0, d.standardApr);
  }
  return Math.max(0, d.apr);
}

function weightedAprForPain(debts: Debt[]): number {
  let num = 0;
  let den = 0;
  for (const d of debts) {
    const b = Math.max(0, d.balance);
    if (b <= EPS) continue;
    num += b * aprForPain(d);
    den += b;
  }
  return den > EPS ? num / den : 0;
}

function modelledMonthlyInterest(debts: Debt[], asOf: Date): number {
  let s = 0;
  for (const d of debts) {
    if (d.balance <= EPS) continue;
    const eff = effectiveAprForDebt(d, asOf);
    s += d.balance * (eff / 12 / 100);
  }
  return s;
}

function promoEndingWithinDays(debt: Debt, asOf: Date, days: number): boolean {
  if (!debt.interestFreeUntil?.trim()) return false;
  const until = new Date(debt.interestFreeUntil);
  if (Number.isNaN(until.getTime())) return false;
  if (asOf.getTime() >= until.getTime()) return false;
  const msLeft = until.getTime() - asOf.getTime();
  const windowMs = days * 24 * 60 * 60 * 1000;
  return msLeft >= 0 && msLeft <= windowMs;
}

function checkZeroPctExpiry(debts: Debt[], asOf: Date): boolean {
  return debts.some((d) => promoEndingWithinDays(d, asOf, EXPIRY_WINDOW_DAYS));
}

function interestToMinimumRatio(
  debts: Debt[],
  asOf: Date,
  progress: RestructureMonthlyProgressInput | null
): number {
  const mins = sumMinimums(debts);
  if (mins <= EPS) return 0;
  const interest =
    progress?.available && progress.estimatedInterestMonthly > EPS
      ? progress.estimatedInterestMonthly
      : modelledMonthlyInterest(debts, asOf);
  return interest / mins;
}

function checkPlateau(
  debts: Debt[],
  asOf: Date,
  progress: RestructureMonthlyProgressInput | null,
  principal: number
): boolean {
  if (principal < MIN_DEBT_FOR_TRIGGERS) return false;

  const ratio = interestToMinimumRatio(debts, asOf, progress);
  const slowReduction =
    progress != null &&
    progress.available === true &&
    progress.hasComparablePriorMonth &&
    progress.debtReductionVsPrior != null &&
    progress.debtReductionVsPrior < 30;

  const interestHeavy = ratio >= 0.78;

  return slowReduction || interestHeavy;
}

function checkInterestPain(
  debts: Debt[],
  asOf: Date,
  progress: RestructureMonthlyProgressInput | null,
  principal: number
): boolean {
  if (principal < MIN_DEBT_FOR_TRIGGERS) return false;

  const wApr = weightedAprForPain(debts);
  const ratio = interestToMinimumRatio(debts, asOf, progress);

  const highApr = wApr >= 19;
  const heavyDrag = ratio >= 0.68;

  const balancesGrowing =
    progress != null &&
    progress.available === true &&
    progress.hasComparablePriorMonth &&
    progress.debtReductionVsPrior != null &&
    progress.debtReductionVsPrior <= -15;

  return highApr || heavyDrag || balancesGrowing;
}

function checkSpareCash(input: EvaluateRestructureTriggerInput): boolean {
  const det =
    input.spareCashDetected != null && input.spareCashDetected >= SPARE_CASH_THRESHOLD;
  const com = input.spareCashCommittedMonthly >= SPARE_CASH_THRESHOLD;
  return det || com;
}

const COPY: Record<
  RestructureTriggerId,
  { headline: string; body: string }
> = {
  zero_pct_expiry: {
    headline: 'Promotional rate ending soon',
    body: 'When a lower rate window closes, it helps to have a plan. You can explore illustrative options that keep everything in one place — no pressure, just clarity.',
  },
  plateau: {
    headline: 'Balances are moving slowly',
    body: 'If things feel stuck, a different structure sometimes makes progress easier. Take a look at gentle, illustrative scenarios when you are ready.',
  },
  interest_pain: {
    headline: 'Interest may be taking a large share',
    body: 'A meaningful part of your payment can go to interest. There are illustrative ways to reduce that over time — compare them in one place when it suits you.',
  },
  spare_cash: {
    headline: 'A little room in your budget',
    body: 'If you have spare cash — from your bank picture or what you have chosen to commit — pairing it with the right structure can sharpen your path. Explore options anytime.',
  },
};

/**
 * Picks at most one restructure prompt by priority (0% expiry → plateau → interest pain → spare cash).
 * Returns null when there are no debts or no condition matches.
 */
export function evaluateRestructureTrigger(
  input: EvaluateRestructureTriggerInput,
  asOf: Date = new Date()
): RestructureTriggerResult | null {
  const { debts } = input;
  const principal = totalPrincipal(debts);
  if (debts.length === 0 || principal < EPS) return null;

  const flags: Record<RestructureTriggerId, boolean> = {
    zero_pct_expiry: checkZeroPctExpiry(debts, asOf),
    plateau: checkPlateau(debts, asOf, input.monthlyProgress, principal),
    interest_pain: checkInterestPain(
      debts,
      asOf,
      input.monthlyProgress,
      principal
    ),
    spare_cash: checkSpareCash(input),
  };

  for (const id of RESTRUCTURE_TRIGGER_PRIORITY) {
    if (flags[id]) {
      const c = COPY[id];
      return { id, headline: c.headline, body: c.body };
    }
  }

  return null;
}
