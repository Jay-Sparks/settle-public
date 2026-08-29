import type { Debt } from '../../types/debt';

function revertApr(debt: Debt): number {
  return Math.max(0, debt.standardApr ?? debt.apr);
}

function promoApr(debt: Debt): number {
  return Math.max(0, debt.promotionalApr ?? 0);
}

/** APR applied for interest accrual this simulated month */
export function effectiveAprForDebt(debt: Debt, simDate: Date): number {
  if (debt.interestFreeUntil) {
    const until = new Date(debt.interestFreeUntil);
    if (simDate.getTime() < until.getTime()) {
      if (debt.type === 'credit_card') {
        const kind = debt.creditCardBalanceKind ?? 'unknown';
        if (kind === 'balance_transfer' || kind === 'cash_transfer') {
          return promoApr(debt);
        }
        if (kind === 'spending') {
          return revertApr(debt);
        }
        return (promoApr(debt) + revertApr(debt)) / 2;
      }
      return promoApr(debt);
    }
    return revertApr(debt);
  }
  return debt.apr;
}

/** Approximate months until promo / interest-free end (from simDate); null if none. */
export function monthsUntilInterestFreeEnds(
  debt: Debt,
  simDate: Date
): number | null {
  if (!debt.interestFreeUntil) return null;
  const until = new Date(debt.interestFreeUntil);
  const ms = until.getTime() - simDate.getTime();
  if (ms <= 0) return 0;
  return ms / (30.44 * 24 * 60 * 60 * 1000);
}
