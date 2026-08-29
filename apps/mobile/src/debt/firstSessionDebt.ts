import {
  withInferredLoanRemainingTermMonths,
  type CandidateDebt,
  type OverpaymentEffect,
} from '@debtwise/core';

/** User-selectable types in the onboarding list (kept narrow on purpose). */
export type OnboardingDebtType = 'credit_card' | 'loan';

/** Loan overpayment paths we surface in first-session capture (matches core `OverpaymentEffect` minus `mixed`). */
export type OnboardingLoanOverpaymentEffect = Extract<
  OverpaymentEffect,
  'reduce_term' | 'reduce_payment'
>;

export type FirstDebtFormValues = {
  name: string;
  balance: string;
  apr: string;
  minimumPayment: string;
  type?: OnboardingDebtType;
  isInArrears?: boolean;
  /** Credit card: optional 0% / interest-free promotional window. */
  hasZeroPctPromo?: boolean;
  /** YYYY-MM-DD — when {@link hasZeroPctPromo} is true. */
  promoEndDate?: string;
  /** Loan / BNPL-style overpayment routing (ignored for credit cards in the engine). */
  overpaymentEffect?: OnboardingLoanOverpaymentEffect;
};

const FIRST_DEBT_ID_PREFIX = 'onboarding-debt';

let onboardingIdCounter = 0;

export function newOnboardingFirstDebtId(): string {
  onboardingIdCounter += 1;
  return `${FIRST_DEBT_ID_PREFIX}-${Date.now().toString(36)}-${onboardingIdCounter}`;
}

/**
 * Build a CandidateDebt from a single onboarding row. The caller is
 * responsible for providing a stable id when one already exists (i.e. when
 * editing a row that the user has previously typed).
 */
export function buildFirstDebtCandidate(
  input: FirstDebtFormValues,
  existingId?: string
): CandidateDebt | null {
  const name = input.name.trim() || 'My debt';
  const balance = parseFloat(input.balance.replace(/,/g, ''));
  const apr = parseFloat(input.apr);
  const minimumPayment = parseFloat(input.minimumPayment.replace(/,/g, ''));

  if (
    !Number.isFinite(balance) ||
    balance <= 0 ||
    !Number.isFinite(apr) ||
    apr < 0 ||
    !Number.isFinite(minimumPayment) ||
    minimumPayment < 0
  ) {
    return null;
  }

  const debtType = input.type ?? 'credit_card';
  const roundedApr = Math.round(apr * 100) / 100;

  const base: CandidateDebt = {
    id: existingId ?? newOnboardingFirstDebtId(),
    name,
    balance: Math.round(balance * 100) / 100,
    apr: roundedApr,
    minimumPayment: Math.round(minimumPayment * 100) / 100,
    type: debtType,
    ...(input.isInArrears === true ? { isInArrears: true } : {}),
  };

  if (debtType === 'credit_card' && input.hasZeroPctPromo) {
    const raw = input.promoEndDate?.trim() ?? '';
    const parsed = new Date(`${raw}T12:00:00`);
    if (!raw || Number.isNaN(parsed.getTime())) {
      return null;
    }
    return {
      ...base,
      interestFreeUntil: parsed.toISOString(),
      promotionalApr: 0,
      standardApr: roundedApr,
    };
  }

  if (debtType === 'loan') {
    const effect: OnboardingLoanOverpaymentEffect =
      input.overpaymentEffect === 'reduce_payment' ? 'reduce_payment' : 'reduce_term';
    return withInferredLoanRemainingTermMonths({
      ...base,
      overpaymentAllowed: true,
      overpaymentEffect: effect,
    });
  }

  return base;
}

/**
 * Rough check: first-month interest vs minimum (illustrative; same spirit as core unsustainable CC check).
 */
export function minimumCoversInterest(debt: CandidateDebt): boolean {
  const balance = Math.max(0, debt.balance);
  const monthlyInterest = (balance * (debt.apr / 100)) / 12;
  return debt.minimumPayment > monthlyInterest + 0.5;
}

export type FirstSessionInsight = 'working' | 'at_risk';

export function firstSessionInsight(
  debt: CandidateDebt,
  baselineVeryLong: boolean | undefined
): FirstSessionInsight {
  if (baselineVeryLong) return 'at_risk';
  return minimumCoversInterest(debt) ? 'working' : 'at_risk';
}

/**
 * Portfolio-level insight used by the unified plan/wow screen. We escalate to
 * 'at_risk' if any debt is at risk, the simulation hit the long-horizon cap,
 * or any debt is flagged as currently in arrears.
 */
export function firstSessionPortfolioInsight(
  debts: CandidateDebt[],
  baselineVeryLong: boolean | undefined
): FirstSessionInsight {
  if (baselineVeryLong) return 'at_risk';
  if (debts.some((d) => d.isInArrears === true)) return 'at_risk';
  if (debts.some((d) => !minimumCoversInterest(d))) return 'at_risk';
  return 'working';
}
