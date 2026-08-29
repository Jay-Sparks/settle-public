import type { CandidateDebt } from '../mobileApi/client';

const EPS = 0.01;

/**
 * Fixed monthly payment for a level-payment instalment loan (principal + interest),
 * so the balance reaches zero in exactly `termMonths` at the given APR.
 * Used for consolidation scenarios and for loan/BNPL rows with `remainingTermMonths`.
 */
export function amortizingMonthlyPayment(
  principal: number,
  annualAprPercent: number,
  termMonths: number
): number {
  const p = Math.max(0, principal);
  const n = Math.max(1, Math.floor(termMonths));
  if (p <= EPS) return 0;
  const r = annualAprPercent / 12 / 100;
  if (r < 1e-12) return p / n;
  const pow = Math.pow(1 + r, n);
  return (p * (r * pow)) / (pow - 1);
}

function roundMoney(x: number): number {
  return Math.round(x * 100) / 100;
}

/** One row of a loan amortization schedule (minimum or level instalment per month). */
export type AmortizationScheduleRow = {
  month: number;
  payment: number;
  interest: number;
  principal: number;
  remainingBalance: number;
};

/**
 * Month-by-month principal vs interest for a loan/BNPL.
 * When `minimumPayment` is positive, each month uses that amount (contractual minimum),
 * until the balance clears (may take more or fewer months than `termMonths`).
 * When `minimumPayment` is 0, uses the level payment that clears the loan in exactly
 * `termMonths` (same as {@link amortizingMonthlyPayment}).
 * Returns null if a positive minimum does not cover first-month interest (negative
 * amortization in this model).
 */
export function buildLoanAmortizationSchedule(
  principal: number,
  annualAprPercent: number,
  termMonths: number,
  minimumPayment: number
): AmortizationScheduleRow[] | null {
  const balance0 = Math.max(0, principal);
  const n = Math.floor(termMonths);
  if (balance0 <= EPS || n <= 0) return null;

  const level = amortizingMonthlyPayment(balance0, annualAprPercent, n);
  const minP = Math.max(0, minimumPayment);
  const monthlyRate = annualAprPercent / 12 / 100;

  let monthlyScheduled: number;
  if (minP > EPS) {
    const firstInterest =
      monthlyRate < 1e-15 ? 0 : balance0 * monthlyRate;
    if (minP <= firstInterest + EPS) return null;
    monthlyScheduled = minP;
  } else {
    monthlyScheduled = level;
  }

  let balance = balance0;
  const rows: AmortizationScheduleRow[] = [];
  const maxMonths = 600;

  for (let month = 1; month <= maxMonths; month++) {
    if (balance <= EPS) break;

    const interest = monthlyRate < 1e-15 ? 0 : balance * monthlyRate;
    const totalDue = balance + interest;
    let payment = Math.min(monthlyScheduled, totalDue);
    let principalPaid = payment - interest;
    if (principalPaid > balance) {
      principalPaid = balance;
      payment = interest + principalPaid;
    }
    if (principalPaid < 0) principalPaid = 0;

    balance = Math.max(0, balance - principalPaid);

    const intR = roundMoney(interest);
    const prR = roundMoney(principalPaid);
    rows.push({
      month,
      payment: roundMoney(intR + prR),
      interest: intR,
      principal: prR,
      remainingBalance: roundMoney(balance),
    });

    if (balance <= EPS) break;
  }

  return rows.length > 0 ? rows : null;
}

/**
 * Schedule when no remaining term is known: pay `minimumPayment` each month until the
 * balance clears (same month logic as minimum-only paths). Returns null if the minimum
 * does not cover interest on the opening balance (negative amortization in this model).
 */
export function buildLoanSchedulePayingMinimumOnly(
  principal: number,
  annualAprPercent: number,
  minimumPayment: number
): AmortizationScheduleRow[] | null {
  const balance0 = Math.max(0, principal);
  const minP = Math.max(0, minimumPayment);
  if (balance0 <= EPS || minP <= EPS) return null;

  const monthlyRate = annualAprPercent / 12 / 100;
  let balance = balance0;

  const firstInterest = monthlyRate < 1e-15 ? 0 : balance * monthlyRate;
  if (minP <= firstInterest + EPS) return null;

  const rows: AmortizationScheduleRow[] = [];
  for (let month = 1; month <= 600; month++) {
    if (balance <= EPS) break;

    const interest = monthlyRate < 1e-15 ? 0 : balance * monthlyRate;
    const totalDue = balance + interest;
    let payment = Math.min(minP, totalDue);
    let principalPaid = payment - interest;
    if (principalPaid > balance) {
      principalPaid = balance;
      payment = interest + principalPaid;
    }
    if (principalPaid < 0) principalPaid = 0;

    balance = Math.max(0, balance - principalPaid);

    const intR = roundMoney(interest);
    const prR = roundMoney(principalPaid);
    rows.push({
      month,
      payment: roundMoney(intR + prR),
      interest: intR,
      principal: prR,
      remainingBalance: roundMoney(balance),
    });

    if (balance <= EPS) break;
  }

  return rows.length > 0 ? rows : null;
}

/**
 * Months to clear the balance if you pay `monthlyPayment` every month (same model as
 * {@link buildLoanSchedulePayingMinimumOnly}). Pairs with {@link amortizingMonthlyPayment}
 * to move between payoff length at a fixed payment and the level payment for a chosen term.
 */
export function monthsToRepayAtFixedMonthlyPayment(
  principal: number,
  annualAprPercent: number,
  monthlyPayment: number
): number | null {
  const sch = buildLoanSchedulePayingMinimumOnly(
    principal,
    annualAprPercent,
    monthlyPayment
  );
  return sch ? sch.length : null;
}

/**
 * When `remainingTermMonths` is missing (undefined/null) or non-positive, set it
 * from balance + APR + minimum payment via {@link monthsToRepayAtFixedMonthlyPayment}.
 * No effect on credit cards. When inference fails (e.g. minimum does not cover
 * interest), returns `d` unchanged.
 *
 * Repayment simulation with a positive minimum still schedules that minimum
 * each month; this field mainly supports instalment/audit consistency and UI.
 */
export function withInferredLoanRemainingTermMonths(
  d: CandidateDebt
): CandidateDebt {
  if (d.type !== 'loan' && d.type !== 'bnpl') return d;
  if (
    d.remainingTermMonths != null &&
    Number.isFinite(d.remainingTermMonths) &&
    d.remainingTermMonths > 0
  ) {
    return d;
  }
  const balance = Math.max(0, d.balance);
  if (balance <= EPS) return d;
  const inferred = monthsToRepayAtFixedMonthlyPayment(
    balance,
    d.apr,
    Math.max(0, d.minimumPayment)
  );
  if (inferred == null) return d;
  return { ...d, remainingTermMonths: inferred };
}
