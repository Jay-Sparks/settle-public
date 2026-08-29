import type { Debt, DebtPortfolio, OverpaymentEffect } from '../../types/debt';
import {
  applyBalanceTransferToDebt,
  DEFAULT_MINIMUM_PAYMENT_PERCENT,
  isCreditCardDebtUnsustainable,
  shouldAssumeBalanceTransferAtPromoEnd,
} from './balanceTransfer';
import { amortizingMonthlyPayment } from './amortization';
import { effectiveAprForDebt, monthsUntilInterestFreeEnds } from './effectiveApr';
import type { StrategyGoal } from './strategyGoals';
import { sortDebtsForStrategyGoal } from './strategyGoals';

type StrategyType = DebtPortfolio['strategy'];

export interface DebtPaymentBreakdown {
  debtId: string;
  name: string;
  payment: number;
  interestPaid: number;
  principalPaid: number;
  remainingBalance: number;
}

export type BalanceTransferSimulationEvent = {
  type: 'balance_transfer';
  debtId: string;
  debtName: string;
  message: string;
  feeAmount: number;
};

export interface RepaymentMonth {
  month: number;
  payments: DebtPaymentBreakdown[];
  totalPayment: number;
  /** Modelled balance-transfer steps (fee added, new promo). */
  events?: BalanceTransferSimulationEvent[];
}

export type RepaymentPlan = RepaymentMonth[];

const EPSILON = 0.01;

/**
 * Hard cap on simulated months (safety rail against pathological inputs).
 * All debts are simulated together month-by-month until sum(balances)≈0 or this cap.
 */
export const REPAYMENT_SIMULATION_MAX_MONTHS = 600;

type DebtState = Debt & {
  currentBalance: number;
  /**
   * Level instalment implied by balance + APR + remaining term (loan/BNPL only).
   * When `minimumPayment` is positive, the scheduled base payment is that minimum (aligned with
   * {@link buildLoanAmortizationSchedule}). When minimum is zero, the scheduled base payment
   * is this level instalment when set.
   */
  installmentLevelPayment?: number;
};

export type RepaymentPlanOptions = {
  /** Calendar anchor for interest-free boundaries and priority tweaks (default: now) */
  asOfDate?: Date;
  /**
   * When set, extra payments follow goal-aware ordering instead of avalanche/snowball.
   */
  strategyGoal?: StrategyGoal;
  /**
   * When false, credit cards do not auto-simulate balance transfers.
   * Use this for "do nothing" baselines; scenarios can still model a transfer explicitly.
   * Default: true.
   */
  assumeBalanceTransfers?: boolean;
  /**
   * Benchmark-only revolving-card minimum: retain the entered payment as a
   * cash floor, while requiring enough to cover monthly interest plus the
   * saved/default percentage of balance. Other scenarios retain the existing
   * fixed-payment behaviour.
   */
  creditCardMinimumMode?: 'fixed' | 'interest_plus_percentage_with_floor';
};

function clonePortfolioDebts(portfolio: DebtPortfolio, asOf: Date): DebtState[] {
  return portfolio.debts.map((d) => {
    const row: DebtState = {
      ...d,
      currentBalance: d.balance,
    };
    const term = d.remainingTermMonths;
    if (
      debtUsesOverpaymentEffectModel(d) &&
      term != null &&
      term > 0 &&
      d.balance > EPSILON
    ) {
      const apr0 = effectiveAprForDebt(d, asOf);
      const level = amortizingMonthlyPayment(
        d.balance,
        apr0,
        Math.floor(term)
      );
      if (level > EPSILON) {
        row.installmentLevelPayment = level;
      }
    }
    return row;
  });
}

function anyActiveDebt(debts: DebtState[]): boolean {
  return debts.some((d) => d.currentBalance > EPSILON);
}

function addCalendarMonths(base: Date, months: number): Date {
  const d = new Date(base.getTime());
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) {
    d.setDate(0);
  }
  return d;
}

function getMonthlyRate(apr: number): number {
  return apr / 12 / 100;
}

/** Share of *extra* principal that accelerates payoff (rest models payment relief). Default: full term reduction. */
export function overpaymentTermFraction(
  effect?: OverpaymentEffect
): number {
  if (effect === 'reduce_payment') return 0;
  if (effect === 'mixed') return 0.5;
  return 1;
}

function debtUsesOverpaymentEffectModel(d: Debt): boolean {
  return d.type === 'loan' || d.type === 'bnpl';
}

export { effectiveAprForDebt } from './effectiveApr';

/**
 * Sort key for avalanche: higher = pay extra here first.
 * Tweaks: deprioritise long 0% periods; boost when promo ending soon; soften when overpayment fees.
 */
function avalancheExtraPriority(debt: DebtState, simDate: Date): number {
  const eff = effectiveAprForDebt(debt, simDate);
  let score = eff;

  const mLeft = monthsUntilInterestFreeEnds(debt, simDate);
  if (mLeft != null && eff < 0.05) {
    if (mLeft > 3) {
      score -= 8;
    } else if (mLeft > 0) {
      score += 6;
    }
  }

  const fee = debt.overpaymentFeePercent ?? 0;
  if (fee > 0) {
    score -= Math.min(fee * 0.15, 3);
  }

  if (debtUsesOverpaymentEffectModel(debt)) {
    const e = debt.overpaymentEffect ?? 'reduce_term';
    if (e === 'reduce_term') score += 2;
    else if (e === 'mixed') score += 0.25;
    else score -= 2.5;
  }

  return score;
}

/** Tie-break adjustments after ordering snowball by smallest balance first */
function snowballExtraTieBreak(debt: DebtState, simDate: Date): number {
  let adj = 0;
  const eff = effectiveAprForDebt(debt, simDate);
  const mLeft = monthsUntilInterestFreeEnds(debt, simDate);
  if (mLeft != null && eff < 0.05) {
    if (mLeft > 3) adj += 1;
    else if (mLeft > 0) adj -= 1;
  }
  const fee = debt.overpaymentFeePercent ?? 0;
  if (fee > 0) adj += fee * 0.01;
  if (debtUsesOverpaymentEffectModel(debt)) {
    const e = debt.overpaymentEffect ?? 'reduce_term';
    if (e === 'reduce_payment') adj += 0.35;
    else if (e === 'mixed') adj += 0.12;
    else adj -= 0.2;
  }
  return adj;
}

function sortDebtsForExtra(
  debts: DebtState[],
  strategy: StrategyType,
  simDate: Date,
  options?: RepaymentPlanOptions
): DebtState[] {
  const active = debts.filter(
    (d) => d.currentBalance > EPSILON && d.overpaymentAllowed !== false
  );

  if (options?.strategyGoal) {
    return sortDebtsForStrategyGoal(active, simDate, options.strategyGoal);
  }

  if (strategy === 'avalanche') {
    return [...active].sort((a, b) => {
      const pb = avalancheExtraPriority(b, simDate);
      const pa = avalancheExtraPriority(a, simDate);
      if (pb !== pa) return pb - pa;
      if (b.currentBalance !== a.currentBalance) {
        return b.currentBalance - a.currentBalance;
      }
      return a.id.localeCompare(b.id);
    });
  }

  return [...active].sort((a, b) => {
    if (a.currentBalance !== b.currentBalance) {
      return a.currentBalance - b.currentBalance;
    }
    const pa = snowballExtraTieBreak(a, simDate);
    const pb = snowballExtraTieBreak(b, simDate);
    if (pa !== pb) return pa - pb;
    if (b.apr !== a.apr) return b.apr - a.apr;
    return a.id.localeCompare(b.id);
  });
}

function applyOverpaymentFee(
  additional: number,
  feePercent: number | undefined
): number {
  if (!feePercent || feePercent <= 0) return additional;
  const pct = Math.min(feePercent, 100);
  return additional * (1 - pct / 100);
}

export function calculateRepaymentPlan(
  portfolio: DebtPortfolio,
  options?: RepaymentPlanOptions
): RepaymentPlan {
  const asOf = options?.asOfDate ?? new Date();
  const debts = clonePortfolioDebts(portfolio, asOf);
  const plan: RepaymentPlan = [];

  if (debts.length === 0) {
    return plan;
  }

  let month = 1;

  while (anyActiveDebt(debts) && month <= REPAYMENT_SIMULATION_MAX_MONTHS) {
    const simDate = addCalendarMonths(asOf, month - 1);
    const monthEvents: BalanceTransferSimulationEvent[] = [];

    const assumeTransfers = options?.assumeBalanceTransfers !== false;

    for (const debt of debts) {
      if (debt.type !== 'credit_card' || debt.currentBalance <= EPSILON) {
        continue;
      }
      if (!assumeTransfers) {
        continue;
      }
      if (!shouldAssumeBalanceTransferAtPromoEnd(debt, debt.currentBalance, simDate)) {
        continue;
      }
      const { feeAmount, newBalance } = applyBalanceTransferToDebt(
        debt,
        debt.currentBalance,
        simDate
      );
      debt.currentBalance = newBalance;
      monthEvents.push({
        type: 'balance_transfer',
        debtId: debt.id,
        debtName: debt.name,
        message:
          '0% period ended with a remaining balance — the model assumes a balance transfer (fee applied, new interest-free window).',
        feeAmount,
      });
    }

    for (const debt of debts) {
      if (debt.type !== 'credit_card' || debt.currentBalance <= EPSILON) {
        continue;
      }
      if (!assumeTransfers) {
        continue;
      }
      if (
        !isCreditCardDebtUnsustainable(
          debt,
          debt.currentBalance,
          simDate,
          EPSILON
        )
      ) {
        continue;
      }
      const { feeAmount, newBalance } = applyBalanceTransferToDebt(
        debt,
        debt.currentBalance,
        simDate
      );
      debt.currentBalance = newBalance;
      monthEvents.push({
        type: 'balance_transfer',
        debtId: debt.id,
        debtName: debt.name,
        message:
          'A balance transfer may be required in this model when the minimum no longer covers interest — fee applied, new interest-free window assumed.',
        feeAmount,
      });
    }

    const payments: DebtPaymentBreakdown[] = [];

    const interestById = new Map<string, number>();
    const basePaymentById = new Map<string, number>();

    for (const debt of debts) {
      if (debt.currentBalance <= EPSILON) {
        interestById.set(debt.id, 0);
        basePaymentById.set(debt.id, 0);
        continue;
      }

      const aprEff = effectiveAprForDebt(debt, simDate);
      const monthlyRate = getMonthlyRate(aprEff);
      const interest = debt.currentBalance * monthlyRate;
      interestById.set(debt.id, interest);

      const totalBeforePayment = debt.currentBalance + interest;
      const minP = Math.max(0, debt.minimumPayment);
      let scheduled: number;
      if (
        debt.type === 'credit_card' &&
        options?.creditCardMinimumMode ===
          'interest_plus_percentage_with_floor'
      ) {
        const percent = Math.max(
          0,
          debt.minimumPaymentPercent ?? DEFAULT_MINIMUM_PAYMENT_PERCENT
        );
        const interestPlusPrincipal =
          interest + debt.currentBalance * (percent / 100);
        scheduled = Math.max(minP, interestPlusPrincipal);
      } else if (minP > EPSILON) {
        scheduled = minP;
      } else if (
        debt.installmentLevelPayment != null &&
        debt.installmentLevelPayment > EPSILON
      ) {
        scheduled = debt.installmentLevelPayment;
      } else {
        scheduled = minP;
      }
      const basePayment = Math.min(scheduled, totalBeforePayment);
      basePaymentById.set(debt.id, basePayment);
    }

    let remainingExtra = Math.max(portfolio.extraMonthlyPayment, 0);
    const orderedDebts = sortDebtsForExtra(
      debts,
      portfolio.strategy,
      simDate,
      options
    );
    const finalPaymentById = new Map<string, number>();

    for (const debt of debts) {
      finalPaymentById.set(debt.id, basePaymentById.get(debt.id) ?? 0);
    }

    while (remainingExtra > EPSILON) {
      let appliedInThisPass = 0;

      for (const debt of orderedDebts) {
        if (remainingExtra <= EPSILON) break;
        if (debt.currentBalance <= EPSILON) continue;
        if (debt.overpaymentAllowed === false) continue;

        const interest = interestById.get(debt.id) ?? 0;
        const totalBeforePayment = debt.currentBalance + interest;
        const currentPayment = finalPaymentById.get(debt.id) ?? 0;

        const maxAdditional = Math.max(totalBeforePayment - currentPayment, 0);
        if (maxAdditional <= EPSILON) continue;

        const rawAdditional = Math.min(remainingExtra, maxAdditional);
        if (rawAdditional <= EPSILON) continue;

        const additional = Math.min(
          applyOverpaymentFee(rawAdditional, debt.overpaymentFeePercent),
          maxAdditional
        );
        if (additional <= EPSILON) continue;

        finalPaymentById.set(debt.id, currentPayment + additional);
        remainingExtra -= rawAdditional;
        appliedInThisPass += rawAdditional;
      }

      if (appliedInThisPass <= EPSILON) {
        break;
      }
    }

    let totalPaymentThisMonth = 0;

    for (const debt of debts) {
      const interest = interestById.get(debt.id) ?? 0;
      let payment = finalPaymentById.get(debt.id) ?? 0;

      if (debt.currentBalance <= EPSILON || payment <= 0) {
        payments.push({
          debtId: debt.id,
          name: debt.name,
          payment: 0,
          interestPaid: 0,
          principalPaid: 0,
          remainingBalance: Math.max(debt.currentBalance, 0),
        });
        continue;
      }

      const totalBeforePayment = debt.currentBalance + interest;
      if (payment > totalBeforePayment) {
        payment = totalBeforePayment;
      }

      const interestPaid = Math.min(interest, payment);
      const principalTotal = Math.max(payment - interestPaid, 0);

      const baseP = Math.min(
        basePaymentById.get(debt.id) ?? 0,
        totalBeforePayment
      );
      const intFromBase = Math.min(interest, baseP);
      const prinFromBase = Math.max(0, baseP - intFromBase);
      const prinFromExtra = Math.max(0, principalTotal - prinFromBase);

      let principalPaid = principalTotal;
      if (
        debtUsesOverpaymentEffectModel(debt) &&
        prinFromExtra > EPSILON &&
        debt.overpaymentAllowed !== false
      ) {
        const tf = overpaymentTermFraction(debt.overpaymentEffect);
        principalPaid = prinFromBase + prinFromExtra * tf;
        const toRelief = prinFromExtra * (1 - tf);
        if (toRelief > EPSILON) {
          const red = Math.min(
            debt.minimumPayment * 0.25,
            toRelief * 0.45
          );
          debt.minimumPayment = Math.max(0, debt.minimumPayment - red);
        }
      }

      let newBalance = totalBeforePayment - interestPaid - principalPaid;
      if (newBalance < EPSILON) {
        newBalance = 0;
      }
      debt.currentBalance = newBalance;

      totalPaymentThisMonth += payment;

      payments.push({
        debtId: debt.id,
        name: debt.name,
        payment,
        interestPaid,
        principalPaid,
        remainingBalance: newBalance,
      });
    }

    plan.push({
      month,
      payments,
      totalPayment: totalPaymentThisMonth,
      events: monthEvents.length > 0 ? monthEvents : undefined,
    });

    month += 1;
  }

  return plan;
}

/** Human-readable caveats for strategy / simulation UI */
export function collectRepaymentPlanNotes(portfolio: DebtPortfolio): string[] {
  const notes: string[] = [];
  for (const d of portfolio.debts) {
    if (d.interestFreeUntil) {
      const until = new Date(d.interestFreeUntil);
      if (Number.isNaN(until.getTime())) continue;
      const label = until.toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      });
      notes.push(
        `${d.name}: interest-free or promo rate until ${label} (then standard APR applies in the model).`
      );
    }
    if (d.overpaymentAllowed === false) {
      notes.push(
        `${d.name}: overpayments are turned off — extra strategy payments won’t go here.`
      );
    }
    if (d.overpaymentFeePercent && d.overpaymentFeePercent > 0) {
      notes.push(
        `${d.name}: overpayments may incur about ${d.overpaymentFeePercent}% in fees in this simplified model.`
      );
    }
    if (d.earlyRepaymentCharge != null && d.earlyRepaymentCharge > 0) {
      notes.push(
        `${d.name}: an early repayment charge is recorded — we don’t add it month-by-month; check your agreement.`
      );
    }
    if (debtUsesOverpaymentEffectModel(d) && d.overpaymentAllowed !== false) {
      const e = d.overpaymentEffect ?? 'reduce_term';
      if (e === 'reduce_payment') {
        notes.push(
          `${d.name}: overpayments on this loan are set to mainly reduce your monthly payment rather than shortening the term — it may improve cash flow but not reduce total duration as much.`
        );
      } else if (e === 'mixed') {
        notes.push(
          `${d.name}: overpayments are set to split between shorter term and lower payments (simplified 50/50).`
        );
      }
    }
  }
  if (
    portfolio.debts.some(
      (d) => d.type === 'credit_card' && d.balance > EPSILON
    )
  ) {
    notes.push(
      'Credit cards: if a 0% period ends and you would still owe a balance, we assume you transfer on that date. If the minimum would not cover interest after a promo, we also model a transfer. Fees and the new 0% length are editable per debt.'
    );
  }
  return notes;
}

/**
 * One-line summary for optimisation / results UI from loan/BNPL overpayment behaviour
 * (defaults to term reduction when unset). Shown even when extra monthly is zero
 * so users see how their loan settings affect future overpayments.
 */
export function dominantOverpaymentStrategyNote(
  portfolio: DebtPortfolio
): string | null {
  let sumTf = 0;
  let weight = 0;
  for (const d of portfolio.debts) {
    if (d.overpaymentAllowed === false) continue;
    if (!debtUsesOverpaymentEffectModel(d)) continue;
    const b = Math.max(d.balance, 0);
    if (b <= EPSILON) continue;
    sumTf += overpaymentTermFraction(d.overpaymentEffect) * b;
    weight += b;
  }
  if (weight <= EPSILON) return null;

  const avg = sumTf / weight;
  const withExtra = portfolio.extraMonthlyPayment > EPSILON;
  const lead = withExtra
    ? 'This strategy'
    : 'If you add overpayments, this setup';

  if (avg >= 0.66) {
    return `${lead} mostly shortens your repayment timeline.`;
  }
  if (avg <= 0.34) {
    return `${lead} is weighted toward reducing monthly payments rather than shortening the overall timeline.`;
  }
  return `${lead} mixes timeline and payment relief across your loans.`;
}
