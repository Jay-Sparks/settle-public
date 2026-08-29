import type { Debt } from '../../types/debt';
import { effectiveAprForDebt } from './effectiveApr';

export const DEFAULT_BALANCE_TRANSFER_FEE_PERCENT = 4.99;
export const DEFAULT_MINIMUM_PAYMENT_PERCENT = 1;
export const DEFAULT_BALANCE_TRANSFER_PROMO_MONTHS = 18;

function addCalendarMonths(base: Date, months: number): Date {
  const d = new Date(base.getTime());
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) {
    d.setDate(0);
  }
  return d;
}

/** Monthly interest at effective APR for this date (revolving). */
export function monthlyInterestCharge(
  debt: Debt,
  balance: number,
  simDate: Date
): number {
  const eff = effectiveAprForDebt(debt, simDate);
  return balance * (eff / 12 / 100);
}

/**
 * Credit card where minimum payment does not cover interest at current effective APR
 * (typically after a 0% period ends). Not used during an active 0% promo.
 */
export function isCreditCardDebtUnsustainable(
  debt: Debt,
  balance: number,
  simDate: Date,
  epsilon = 0.01
): boolean {
  if (debt.type !== 'credit_card' || balance <= epsilon) return false;
  const interest = monthlyInterestCharge(debt, balance, simDate);
  if (interest <= epsilon) return false;
  return debt.minimumPayment + epsilon < interest;
}

export type BalanceTransferApplyResult = {
  feeAmount: number;
  newBalance: number;
};

/**
 * True on the first simulated month where the calendar moves from strictly before
 * `interestFreeUntil` to on/after it (promo just ended for interest accrual).
 */
export function crossesInterestFreePromoEnd(
  debt: Debt,
  simDate: Date
): boolean {
  if (debt.type !== 'credit_card' || !debt.interestFreeUntil) return false;
  const until = new Date(debt.interestFreeUntil);
  if (Number.isNaN(until.getTime())) return false;
  const prev = addCalendarMonths(simDate, -1);
  return prev.getTime() < until.getTime() && simDate.getTime() >= until.getTime();
}

/**
 * When the 0% window closes and there is still a balance, the engine assumes a balance
 * transfer (see {@link applyBalanceTransferToDebt}) instead of accruing revert APR first.
 */
export function shouldAssumeBalanceTransferAtPromoEnd(
  debt: Debt,
  balance: number,
  simDate: Date,
  epsilon = 0.01
): boolean {
  if (debt.type !== 'credit_card' || balance <= epsilon) return false;
  return crossesInterestFreePromoEnd(debt, simDate);
}

/**
 * Mutates debt: adds fee to balance, resets to a new interest-free window, sets min as % of new balance.
 * Preserves standardApr for the period after the new promo ends. Used when a 0% window ends with a
 * balance still owed, or when the minimum would not cover interest after revert.
 */
export function applyBalanceTransferToDebt(
  debt: Debt,
  balance: number,
  simDate: Date
): BalanceTransferApplyResult {
  const feePct =
    debt.balanceTransferFeePercent ?? DEFAULT_BALANCE_TRANSFER_FEE_PERCENT;
  const minPct =
    debt.minimumPaymentPercent ?? DEFAULT_MINIMUM_PAYMENT_PERCENT;
  const promoMonths =
    debt.balanceTransferDurationMonths ??
    debt.balanceTransferPromoMonths ??
    DEFAULT_BALANCE_TRANSFER_PROMO_MONTHS;

  const feeAmount = balance * (Math.min(feePct, 100) / 100);
  const newBalance = balance + feeAmount;

  const until = addCalendarMonths(simDate, promoMonths);
  debt.interestFreeUntil = until.toISOString();
  debt.promotionalApr = 0;
  if (debt.standardApr == null || debt.standardApr < 0) {
    debt.standardApr = debt.apr;
  }
  debt.minimumPayment = newBalance * (Math.min(minPct, 100) / 100);

  return { feeAmount, newBalance };
}
