import type { Debt, DebtPortfolio } from '../../types/debt';
import type { StrategyGoal } from './strategyGoals';
import { amortizingMonthlyPayment } from './amortization';
import {
  applyInterestSanityCap,
  planHitSimulatedCap,
  totalInterestFromPlan,
  totalTransferFeesFromPlan,
} from './scenarioComparison';
import { calculateRepaymentPlan, type RepaymentPlan } from './strategy';

const EPS = 0.01;
const MIN_TOTAL_DEBT_GBP = 400;

export type Opportunity = {
  type: string;
  interestSaved: number;
  monthsSaved: number;
  monthlyChange: number;
};

export type OpportunityDetectionThresholds = {
  minInterestSavedGbp: number;
  minMonthsSaved: number;
};

export const DEFAULT_OPPORTUNITY_THRESHOLDS: OpportunityDetectionThresholds = {
  minInterestSavedGbp: 300,
  minMonthsSaved: 6,
};

function addCalendarMonths(base: Date, months: number): Date {
  const d = new Date(base.getTime());
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0);
  return d;
}

function totalPrincipal(debts: Debt[]): number {
  return debts.reduce((s, d) => s + Math.max(0, d.balance), 0);
}

function totalModelledCost(
  plan: RepaymentPlan,
  initialPrincipal: number
): number {
  const interest = totalInterestFromPlan(plan);
  const fees = totalTransferFeesFromPlan(plan);
  const raw = Math.round((interest + fees) * 100) / 100;
  if (initialPrincipal <= EPS) return raw;
  return applyInterestSanityCap(raw, initialPrincipal);
}

function sumMinimums(debts: Debt[]): number {
  return debts.reduce((s, d) => s + Math.max(0, d.minimumPayment), 0);
}

function weightedApr(debts: Debt[]): number {
  let num = 0;
  let den = 0;
  for (const d of debts) {
    const b = Math.max(0, d.balance);
    if (b <= EPS) continue;
    const a =
      d.type === 'credit_card' && d.standardApr != null
        ? d.standardApr
        : d.apr;
    num += b * a;
    den += b;
  }
  return den > EPS ? num / den : 0;
}

function cloneDebts(debts: Debt[]): Debt[] {
  return debts.map((d) => ({ ...d }));
}

/** ~3pp cheaper across the board (refinance / better deals). */
function lowerAprDebts(debts: Debt[]): Debt[] {
  const shave = (x: number) => Math.max(0, x - 3);
  return debts.map((d) => ({
    ...d,
    apr: shave(d.apr),
    standardApr:
      d.standardApr != null && Number.isFinite(d.standardApr)
        ? shave(d.standardApr)
        : d.standardApr,
  }));
}

/** Model moving high-APR card balances to a new 0% window (fee added today). */
function proactiveBalanceTransferDebts(debts: Debt[], asOf: Date): Debt[] {
  return debts.map((d) => {
    if (d.type !== 'credit_card') return { ...d };
    const revert = d.standardApr ?? d.apr;
    if (revert < 14.5 || d.balance < 250) return { ...d };
    const feePct = d.balanceTransferFeePercent ?? 4.99;
    const duration =
      d.balanceTransferDurationMonths ??
      d.balanceTransferPromoMonths ??
      18;
    const minPct = d.minimumPaymentPercent ?? 1;
    const bal = Math.max(0, d.balance);
    const newBal = Math.round(bal * (1 + feePct / 100) * 100) / 100;
    const until = addCalendarMonths(
      asOf,
      Math.max(6, Math.min(Math.floor(duration), 36))
    );
    return {
      ...d,
      balance: newBal,
      interestFreeUntil: until.toISOString(),
      promotionalApr: 0,
      minimumPayment:
        Math.round(newBal * (Math.min(100, Math.max(0, minPct)) / 100) * 100) /
        100,
    };
  });
}

function consolidationPortfolio(debts: Debt[]): Debt[] | null {
  const active = debts.filter((d) => d.balance > EPS);
  if (active.length < 2) return null;
  const principal = totalPrincipal(active);
  if (principal < 500) return null;
  const wa = weightedApr(active);
  const consolidationApr = Math.max(
    5,
    Math.min(14, Math.round((wa - 4) * 10) / 10)
  );
  const term = 54;
  const pay = amortizingMonthlyPayment(principal, consolidationApr, term);
  if (pay <= EPS || !Number.isFinite(pay)) return null;
  return [
    {
      id: '__opp_consolidation__',
      name: 'Consolidation (model)',
      balance: Math.round(principal * 100) / 100,
      apr: consolidationApr,
      minimumPayment: Math.round(pay * 100) / 100,
      type: 'loan',
      remainingTermMonths: term,
    },
  ];
}

type Candidate = Opportunity & { score: number; capped: boolean };

function buildCandidate(
  type: string,
  basePlan: RepaymentPlan,
  baseCost: number,
  baseMonths: number,
  baseFirstPay: number,
  altDebts: Debt[],
  portfolioShell: { extraMonthlyPayment: number; strategy: DebtPortfolio['strategy'] },
  planOpts: { asOfDate: Date; strategyGoal?: StrategyGoal }
): Candidate | null {
  const altPlan = calculateRepaymentPlan(
    { ...portfolioShell, debts: altDebts },
    planOpts
  );
  if (altPlan.length === 0) return null;

  const altPrincipal = totalPrincipal(altDebts);
  const altCost = totalModelledCost(altPlan, altPrincipal);
  const altMonths = altPlan.length;
  const altFirstPay = altPlan[0]?.totalPayment ?? sumMinimums(altDebts);
  const capped = planHitSimulatedCap(altPlan);
  const baseCapped = planHitSimulatedCap(basePlan);

  const interestSaved = Math.round((baseCost - altCost) * 100) / 100;
  const monthsSaved = baseMonths - altMonths;
  const monthlyChange = Math.round((altFirstPay - baseFirstPay) * 100) / 100;

  if (interestSaved < -5 || monthsSaved < -2) return null;
  if (capped && !baseCapped) return null;

  const score =
    Math.max(0, interestSaved) * 1.2 + Math.max(0, monthsSaved) * 48;

  return {
    type,
    interestSaved,
    monthsSaved,
    monthlyChange,
    score,
    capped,
  };
}

function passesThresholds(
  c: Candidate,
  minI: number,
  minM: number
): boolean {
  if (c.capped) return false;
  const hitI = c.interestSaved >= minI;
  const hitM = c.monthsSaved >= minM;
  return hitI || hitM;
}

export type DetectOpportunityInput = {
  debts: Debt[];
  strategy?: DebtPortfolio['strategy'];
  asOfDate?: Date;
  strategyGoal?: StrategyGoal;
  thresholds?: Partial<OpportunityDetectionThresholds>;
};

/**
 * Compares illustrative restructuring scenarios (lower APR, consolidation, proactive balance
 * transfer) to a minimum-payment baseline. Returns the single strongest opportunity if it
 * clears value thresholds — intended for a concise “You could save ~£X” prompt, not exhaustive advice.
 */
export function detectPrimaryDebtOpportunity(
  input: DetectOpportunityInput
): Opportunity | null {
  const minI =
    input.thresholds?.minInterestSavedGbp ??
    DEFAULT_OPPORTUNITY_THRESHOLDS.minInterestSavedGbp;
  const minM =
    input.thresholds?.minMonthsSaved ??
    DEFAULT_OPPORTUNITY_THRESHOLDS.minMonthsSaved;

  const strategy = input.strategy ?? 'avalanche';
  const asOf = input.asOfDate
    ? new Date(input.asOfDate.getTime())
    : new Date();
  const strategyGoal = input.strategyGoal;

  const debts = cloneDebts(input.debts).filter((d) => d.balance > EPS);
  if (debts.length === 0) return null;

  const principalStart = totalPrincipal(debts);
  if (principalStart < MIN_TOTAL_DEBT_GBP) return null;

  const portfolio: DebtPortfolio = {
    debts,
    extraMonthlyPayment: 0,
    strategy,
  };

  const planOpts = { asOfDate: asOf, strategyGoal };
  const basePlan = calculateRepaymentPlan(portfolio, planOpts);
  if (basePlan.length === 0) return null;

  const baseCost = totalModelledCost(basePlan, principalStart);
  const baseMonths = basePlan.length;
  const baseFirstPay = basePlan[0]?.totalPayment ?? sumMinimums(debts);

  const shell = { extraMonthlyPayment: 0, strategy };

  const candidates: Candidate[] = [];

  const lower = buildCandidate(
    'lower_interest',
    basePlan,
    baseCost,
    baseMonths,
    baseFirstPay,
    lowerAprDebts(debts),
    shell,
    planOpts
  );
  if (lower && passesThresholds(lower, minI, minM)) candidates.push(lower);

  const btDebts = proactiveBalanceTransferDebts(debts, asOf);
  const btDiffers = btDebts.some((d, i) => {
    const o = debts[i];
    if (!o) return false;
    if (Math.abs(d.balance - o.balance) > 0.02) return true;
    return (d.interestFreeUntil ?? '') !== (o.interestFreeUntil ?? '');
  });
  if (btDiffers) {
    const bt = buildCandidate(
      'balance_transfer',
      basePlan,
      baseCost,
      baseMonths,
      baseFirstPay,
      btDebts,
      shell,
      planOpts
    );
    if (bt && passesThresholds(bt, minI, minM)) candidates.push(bt);
  }

  const consol = consolidationPortfolio(debts);
  if (consol) {
    const c = buildCandidate(
      'consolidation_loan',
      basePlan,
      baseCost,
      baseMonths,
      baseFirstPay,
      consol,
      shell,
      planOpts
    );
    if (c && passesThresholds(c, minI, minM)) candidates.push(c);
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0]!;
  return {
    type: best.type,
    interestSaved: Math.round(best.interestSaved * 100) / 100,
    monthsSaved: best.monthsSaved,
    monthlyChange: best.monthlyChange,
  };
}
