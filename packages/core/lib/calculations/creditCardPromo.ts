import type { Debt } from '../../types/debt';
import { monthsUntilInterestFreeEnds } from './effectiveApr';

const EPS = 1e-6;
const MONTH_CAP = 2400;

/**
 * Months to clear balance with zero interest and a fixed monthly payment
 * (minimum applied each month until paid). Matches how we treat cards on 0%.
 */
export function monthsToClearAtMinimumPaymentZeroApr(
  balance: number,
  minimumPayment: number
): number | null {
  if (balance <= EPS) return 0;
  if (minimumPayment <= EPS) return null;
  let b = balance;
  let months = 0;
  while (b > EPS && months < MONTH_CAP) {
    const pay = Math.min(minimumPayment, b);
    b -= pay;
    months++;
  }
  if (months >= MONTH_CAP) return null;
  return months;
}

export type CreditCardPromoPayoffAnalysis =
  | { kind: 'not_credit_card' }
  | {
      kind: 'no_promo';
      /** Headline APR applies each simulated month */
      usesHeadlineApr: true;
    }
  | {
      kind: 'promo_active';
      promoEndsLabel: string;
      /** Fractional months until interest-free ends (from asOf) */
      monthsUntilPromoEnds: number;
      monthsToClearAtMinimum: number | null;
      /** True if balance would still be > 0 when the 0% window closes at this minimum */
      willStillOweWhenPromoEnds: boolean;
      /** Same as willStillOweWhenPromoEnds while balance > 0 — strategy assumes BT at promo end */
      modelAssumesBalanceTransferIfDebtRemains: boolean;
    }
  | {
      kind: 'promo_elapsed';
      /** Standard / headline APR applies from this date in the model */
      standardAprLabel: string;
    };

export function analyzeCreditCardPromoVsPayoff(
  debt: Pick<
    Debt,
    'type' | 'balance' | 'minimumPayment' | 'interestFreeUntil' | 'apr' | 'standardApr'
  >,
  asOf: Date = new Date()
): CreditCardPromoPayoffAnalysis {
  if (debt.type !== 'credit_card') {
    return { kind: 'not_credit_card' };
  }

  if (!debt.interestFreeUntil?.trim()) {
    return { kind: 'no_promo', usesHeadlineApr: true };
  }

  const until = new Date(debt.interestFreeUntil);
  if (Number.isNaN(until.getTime())) {
    return { kind: 'no_promo', usesHeadlineApr: true };
  }

  if (asOf.getTime() >= until.getTime()) {
    const revert = debt.standardApr ?? debt.apr;
    return {
      kind: 'promo_elapsed',
      standardAprLabel: Number.isFinite(revert) ? `${revert}%` : 'your saved rate',
    };
  }

  const mPromo = monthsUntilInterestFreeEnds(debt as Debt, asOf) ?? 0;
  const mClear = monthsToClearAtMinimumPaymentZeroApr(
    debt.balance,
    debt.minimumPayment
  );

  const willStillOwe =
    debt.balance > EPS &&
    (mClear === null || mClear > mPromo + 1e-6);

  return {
    kind: 'promo_active',
    promoEndsLabel: until.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    monthsUntilPromoEnds: mPromo,
    monthsToClearAtMinimum: mClear,
    willStillOweWhenPromoEnds: willStillOwe,
    modelAssumesBalanceTransferIfDebtRemains: willStillOwe,
  };
}
