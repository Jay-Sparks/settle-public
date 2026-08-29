import type { Debt, DebtPortfolio } from '../../types/debt';
import type { StrategyGoal } from './strategyGoals';
import { amortizingMonthlyPayment } from './amortization';
import {
  applyInterestSanityCap,
  planHitSimulatedCap,
  totalInterestFromPlan,
  totalTransferFeesFromPlan,
} from './scenarioComparison';
import { calculateRepaymentPlan, REPAYMENT_SIMULATION_MAX_MONTHS } from './strategy';
import { buildTimelineFromPlan, type MonthlySnapshot } from './timelineUtils';

const EPS = 0.01;

/** Midpoint of typical 3–5% balance-transfer fee band (v1 illustrative model). */
export const RESTRUCTURE_V1_BT_FEE_PERCENT = 4;
/** Midpoint of typical 12–18 month 0% promo (v1 illustrative model). */
export const RESTRUCTURE_V1_BT_PROMO_MONTHS = 15;
/** APR multiplier after a ~30% rate reduction (mid of 20–40% band). */
export const RESTRUCTURE_V1_REFINANCE_APR_FACTOR = 0.7;

export type ScenarioType =
  | 'baseline'
  | 'overpayment'
  | 'roundups'
  | 'combined'
  | 'balance_transfer'
  | 'cash_transfer'
  | 'consolidation'
  | 'refinance';

export type ScenarioMetrics = {
  payoffDate: string;
  totalInterest: number;
  transferFeesTotal?: number;
  monthsToPayoff: number;
  /** Typical outflow shown on cards; uses month-1 total payment from engine when available. */
  monthlyPayment?: number;
  timeSavedMonths: number;
  interestSaved: number;
  veryLongRepaymentPeriod?: boolean;
};

export type ConfidenceLevel = 'low' | 'medium' | 'high';

export type MultiScenarioCard = {
  id: ScenarioType;
  title: string;
  metrics: ScenarioMetrics;
  /** Total debt timeline for charting (baseline vs selected). */
  timeline: MonthlySnapshot[];
  /** Short, plain-English explanation of what this scenario changes. */
  explanation: string;
  /** Why it was included (or would be recommended) relative to baseline. */
  recommendationReason: string;
  /** 2–3 plain-English reasons (bullets) for “why am I seeing this?” */
  explanationFactors: string[];
  /** 0–100 confidence score for how reliable/strong this is. */
  confidenceScore: number;
  confidenceLevel: ConfidenceLevel;
  /**
   * Short bullet-style reasons showing _why_ this scenario lands at its
   * confidence level — derived from the same signals as the numeric score
   * (magnitude of benefit, completeness of inputs, approval-dependency, etc).
   *
   * Surfacing these turns the chip from a decorative label into something a
   * Consumer Duty reviewer can justify.
   */
  confidenceFactors: string[];
};

export type MultiScenarioResult = {
  asOf: Date;
  baseline: MultiScenarioCard;
  scenarios: MultiScenarioCard[]; // top alternatives (max 3 by default)
};

export type Decision = {
  scenarioId: ScenarioType;
  action: 'include' | 'exclude';
  reason: string;
};

export type AuditRecord = {
  timestamp: string;
  inputs: {
    debts: Debt[];
    goal: string;
    extraMonthly: number;
    roundups: number;
    /** Present on audits from builds that include spare cash in scenarios. */
    spareCashMonthly?: number;
  };
  baseline: {
    monthsToPayoff: number;
    totalInterest: number;
  };
  scenarios: {
    id: ScenarioType;
    title: string;
    metrics: ScenarioMetrics;
    explanation: string;
    recommendationReason: string;
    explanationFactors: string[];
    confidenceScore: number;
    confidenceLevel: ConfidenceLevel;
    confidenceFactors: string[];
  }[];
  decisions: Decision[];
  output: {
    shown: string[];
    hidden: string[];
  };
};

function addMonthsClamped(start: Date, monthsToAdd: number): Date {
  const d = new Date(start.getTime());
  const day = d.getDate();
  d.setMonth(d.getMonth() + monthsToAdd);
  if (d.getDate() < day) d.setDate(0);
  return d;
}

function sumMinimums(debts: Debt[]): number {
  return debts.reduce((s, d) => s + Math.max(0, d.minimumPayment), 0);
}

function sumPrincipal(debts: Debt[]): number {
  return debts.reduce((s, d) => s + Math.max(0, d.balance), 0);
}

function metricsFromPlan(
  plan: ReturnType<typeof calculateRepaymentPlan>,
  start: Date,
  monthlyPayment?: number,
  initialPrincipal?: number
): Omit<ScenarioMetrics, 'timeSavedMonths' | 'interestSaved'> {
  const interest = totalInterestFromPlan(plan);
  const fees = totalTransferFeesFromPlan(plan);
  const months = plan.length;
  const rawCombined = Math.round((interest + fees) * 100) / 100;
  const combined =
    initialPrincipal != null && initialPrincipal > EPS
      ? applyInterestSanityCap(rawCombined, initialPrincipal)
      : rawCombined;
  const veryLong = planHitSimulatedCap(plan);
  return {
    payoffDate: months <= 0 ? start.toISOString() : addMonthsClamped(start, months - 1).toISOString(),
    totalInterest: combined,
    transferFeesTotal: fees > EPS ? fees : undefined,
    monthsToPayoff: months,
    monthlyPayment,
    veryLongRepaymentPeriod: veryLong ? true : undefined,
  };
}

function diffAgainstBaseline(
  baseMonths: number,
  baseInterest: number,
  row: Omit<ScenarioMetrics, 'timeSavedMonths' | 'interestSaved'>
): ScenarioMetrics {
  const cap = REPAYMENT_SIMULATION_MAX_MONTHS;
  const baseM = Math.min(baseMonths, cap);
  const rowM = Math.min(row.monthsToPayoff, cap);
  return {
    ...row,
    timeSavedMonths: baseM - rowM,
    interestSaved: Math.round((baseInterest - row.totalInterest) * 100) / 100,
  };
}

function monthsDelayBeforeOverpayment(asOf: Date, overpaymentStart: Date): number {
  const a = new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate());
  const s = new Date(
    overpaymentStart.getFullYear(),
    overpaymentStart.getMonth(),
    overpaymentStart.getDate()
  );
  if (s <= a) return 0;
  let months =
    (s.getFullYear() - a.getFullYear()) * 12 + (s.getMonth() - a.getMonth());
  if (s.getDate() < a.getDate()) months -= 1;
  return Math.max(0, months);
}

function snapshotAfterMonths(
  portfolio: DebtPortfolio,
  months: number,
  asOf: Date,
  strategyGoal?: StrategyGoal
): { debts: Debt[]; monthsRun: number; planSlice: ReturnType<typeof calculateRepaymentPlan> } {
  const plan = calculateRepaymentPlan(portfolio, { asOfDate: asOf, strategyGoal });
  if (months <= 0 || plan.length === 0) {
    return { debts: portfolio.debts.map((d) => ({ ...d })), monthsRun: 0, planSlice: [] };
  }
  const run = Math.min(months, plan.length);
  const last = plan[run - 1]!;
  const bal = new Map(last.payments.map((p) => [p.debtId, p.remainingBalance]));
  const debts = portfolio.debts
    .map((d) => ({
      ...d,
      balance: Math.round(Math.max(0, bal.get(d.id) ?? 0) * 100) / 100,
    }))
    .filter((d) => d.balance > EPS);
  return { debts, monthsRun: run, planSlice: plan.slice(0, run) };
}

function lowerAprDebts(debts: Debt[]): Debt[] {
  const f = RESTRUCTURE_V1_REFINANCE_APR_FACTOR;
  const floorApr = (x: number) =>
    Math.max(3, Math.round(x * f * 100) / 100);
  return debts.map((d) => ({
    ...d,
    apr: floorApr(d.apr),
    standardApr:
      d.standardApr != null && Number.isFinite(d.standardApr)
        ? floorApr(d.standardApr)
        : d.standardApr,
  }));
}

function applyPromoTransferToCards(
  debts: Debt[],
  asOf: Date,
  args: { feePercent: number; durationMonths: number; minPaymentPercent: number; label: ScenarioType }
): Debt[] {
  const feePct = Math.min(100, Math.max(0, args.feePercent));
  const duration = Math.max(1, Math.min(36, Math.floor(args.durationMonths)));
  // Use a slightly more realistic post-transfer minimum so the scenario doesn't model
  // a transfer but keep an unsustainably low payment.
  const minPct = Math.min(100, Math.max(2, args.minPaymentPercent));

  return debts.map((d) => {
    if (d.type !== 'credit_card') return { ...d };
    const revert = d.standardApr ?? d.apr;
    if (revert < 14.5 || d.balance < 250) return { ...d };
    const bal = Math.max(0, d.balance);
    const newBal = Math.round(bal * (1 + feePct / 100) * 100) / 100;
    const pctMin = Math.round(newBal * (minPct / 100) * 100) / 100;
    const minPay = Math.max(Math.max(0, d.minimumPayment), pctMin);
    return {
      ...d,
      balance: newBal,
      interestFreeUntil: addMonthsClamped(asOf, duration).toISOString(),
      promotionalApr: 0,
      minimumPayment: minPay,
      // Scenario explicitly models a new 0% window on transferred balance — treat as transfer-type for APR logic.
      creditCardBalanceKind:
        args.label === 'cash_transfer' ? 'cash_transfer' : 'balance_transfer',
    };
  });
}

function consolidationLoanDebts(debts: Debt[]): Debt[] | null {
  const active = debts.filter((d) => d.balance > EPS);
  if (active.length < 2) return null;
  const principal = sumPrincipal(active);
  if (principal < 500) return null;
  const wa =
    active.reduce((s, d) => s + Math.max(0, d.balance) * (d.standardApr ?? d.apr), 0) /
    Math.max(principal, EPS);
  /** Weighted average with a conservative haircut (illustrative consolidation rate). */
  const apr = Math.max(5.5, Math.min(14.9, Math.round(wa * 0.93 * 10) / 10));
  const term = 54;
  const pay = amortizingMonthlyPayment(principal, apr, term);
  if (!Number.isFinite(pay) || pay <= EPS) return null;
  return [
    {
      id: '__scenario_consolidation__',
      name: 'Consolidation (model)',
      balance: Math.round(principal * 100) / 100,
      apr,
      minimumPayment: Math.round(pay * 100) / 100,
      type: 'loan',
      remainingTermMonths: term,
    },
  ];
}

export type ComputeMultiScenarioStrategyParams = {
  debts: Debt[];
  asOfDate?: Date;
  strategy?: DebtPortfolio['strategy'];
  strategyGoal?: StrategyGoal;
  /** Extra monthly for overpayment scenarios (can be 0). */
  extraMonthly?: number;
  /** Roundups monthly for roundups scenarios (can be 0). */
  roundupsMonthly?: number;
  /** Detected or user-committed spare cash toward debt (adds to overpayment bucket in scenarios). */
  spareCashMonthly?: number;
  overpaymentStartDate?: Date;
  /** Max non-baseline scenarios to return (default 3; baseline makes 4 total). */
  maxScenarios?: number;
};

export type ComputeMultiScenarioStrategyWithAuditResult = {
  result: MultiScenarioResult | null;
  audit: AuditRecord | null;
};

function scenarioExplanation(id: ScenarioType): string {
  if (id === 'baseline') return 'Your current setup paying minimums only.';
  if (id === 'roundups') return 'Adds estimated roundups as extra payments.';
  if (id === 'overpayment') return 'Adds a fixed extra payment each month.';
  if (id === 'combined') return 'Combines roundups with a fixed extra payment.';
  if (id === 'balance_transfer') return 'Models moving eligible card balances to 0% for a period (fee applied).';
  if (id === 'cash_transfer') return 'Models a cash transfer offer (fee applied, 0% for a shorter period).';
  if (id === 'consolidation') return 'Models one loan replacing multiple debts at a lower blended rate.';
  if (id === 'refinance') return 'Models a lower interest rate across your debts.';
  return 'Modelled alternative scenario.';
}

function recommendationReason(m: ScenarioMetrics): string {
  if (m.interestSaved >= 300) {
    return `Saves about £${Math.round(m.interestSaved)} in this model.`;
  }
  if (m.timeSavedMonths >= 6) {
    return `Finishes about ${Math.round(m.timeSavedMonths)} months sooner in this model.`;
  }
  if (m.interestSaved > 0.5) {
    return `Saves about £${Math.round(m.interestSaved)} in this model.`;
  }
  if (m.timeSavedMonths >= 1) {
    return `Finishes about ${Math.round(m.timeSavedMonths)} months sooner in this model.`;
  }
  return 'Comparable to baseline in this model.';
}

/** User-facing note tying card balance-type assumptions to copy (credit cards only). */
function creditCardBalanceStructureNote(debts: Debt[]): string {
  const cc = debts.filter((d) => d.type === 'credit_card' && d.balance > EPS);
  if (cc.length === 0) return '';
  const anyUnknown = cc.some(
    (d) => !d.creditCardBalanceKind || d.creditCardBalanceKind === 'unknown'
  );
  if (anyUnknown) {
    return ' This is based on an estimate of how your balance is structured.';
  }
  const labels: Record<string, string> = {
    balance_transfer: 'a balance transfer',
    spending: 'everyday spending',
    cash_transfer: 'a cash transfer',
  };
  const kinds = Array.from(new Set(cc.map((d) => d.creditCardBalanceKind!)));
  if (kinds.length === 1) {
    const phrase = labels[kinds[0]!] ?? 'your answers';
    return ` Based on your balance being primarily from ${phrase}.`;
  }
  return ' Based on how you said your card balances are mostly made up.';
}

function scenarioExplanationSentence(id: ScenarioType, m: ScenarioMetrics): string {
  const pounds = Math.round(Math.max(0, m.interestSaved));
  const months = Math.round(Math.max(0, m.timeSavedMonths));
  if (id === 'balance_transfer' || id === 'cash_transfer') {
    return months >= 1
      ? `This could help you avoid interest during a 0% offer window and finish about ${months} months sooner in the model.`
      : `This could help you avoid interest during a 0% offer window in the model.`;
  }
  if (id === 'consolidation') {
    return `This models replacing multiple debts with one loan; it can reduce interest and simplify payments.`;
  }
  if (id === 'refinance') {
    return pounds >= 100
      ? `This reduces your rates in the model, saving about £${pounds} in interest.`
      : `This reduces your rates in the model.`;
  }
  if (id === 'roundups') {
    return months >= 1
      ? `Roundups add small extra payments, helping you finish about ${months} months sooner in the model.`
      : `Roundups add small extra payments in the model.`;
  }
  if (id === 'overpayment' || id === 'combined') {
    return pounds >= 100
      ? `Extra payments reduce interest and can save about £${pounds} in the model.`
      : `Extra payments reduce your balance faster in the model.`;
  }
  return `This option changes your repayment assumptions in the model.`;
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function confidenceFromScenario(args: {
  id: ScenarioType;
  metrics: ScenarioMetrics;
  debts: Debt[];
}): { score: number; level: ConfidenceLevel; factors: string[] } {
  const { id, metrics, debts } = args;
  let score = 0;
  const factors: string[] = [];

  const is = Math.max(0, metrics.interestSaved);
  if (is > 1000) {
    score += 30;
    factors.push(`Large modelled saving (~£${Math.round(is).toLocaleString()}).`);
  } else if (is > 500) {
    score += 20;
    factors.push(`Meaningful modelled saving (~£${Math.round(is).toLocaleString()}).`);
  } else if (is > 100) {
    score += 10;
  }

  const ms = Math.max(0, metrics.timeSavedMonths);
  if (ms > 12) {
    score += 20;
    factors.push(`Finishes more than a year sooner in this model.`);
  } else if (ms > 6) {
    score += 10;
  }

  const anyMissingTerm = debts.some(
    (d) => (d.type === 'loan' || d.type === 'bnpl') && !d.remainingTermMonths
  );
  if (anyMissingTerm) {
    score += 10;
    factors.push('One or more loan/BNPL terms were estimated — lowers certainty.');
  } else {
    score += 20;
  }

  if (id === 'overpayment') score += 20;
  else if (id === 'roundups') score += 15;
  else if (id === 'combined') score += 15;
  else if (id === 'balance_transfer' || id === 'cash_transfer') score += 10;
  else if (id === 'consolidation') score += 5;
  else if (id === 'refinance') score += 8;

  if (id === 'overpayment' || id === 'roundups' || id === 'combined') {
    score -= 10;
    factors.push('Depends on you keeping up the extra payment month-to-month.');
  }
  if (
    id === 'balance_transfer' ||
    id === 'cash_transfer' ||
    id === 'consolidation' ||
    id === 'refinance'
  ) {
    score -= 10;
    factors.push('Depends on being approved by a lender — not guaranteed.');
  }
  if (metrics.veryLongRepaymentPeriod) {
    score -= 10;
    factors.push('Model hit its safety cap — the long tail is less reliable.');
  }

  const ccActive = debts.filter((d) => d.type === 'credit_card' && d.balance > EPS);
  if (ccActive.length > 0) {
    const allKnown = ccActive.every(
      (d) => d.creditCardBalanceKind && d.creditCardBalanceKind !== 'unknown'
    );
    const anyUnknown = ccActive.some(
      (d) => !d.creditCardBalanceKind || d.creditCardBalanceKind === 'unknown'
    );
    if (allKnown) {
      score += 10;
      factors.push('Card balance types are confirmed, so APR handling is precise.');
    } else if (anyUnknown) {
      score -= 5;
      factors.push('Card balance type is not set on at least one card — APR handling is an estimate.');
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const level: ConfidenceLevel = score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low';
  return { score, level, factors: Array.from(new Set(factors)).slice(0, 4) };
}

function explanationFactorsForScenario(args: {
  id: ScenarioType;
  debts: Debt[];
  metrics: ScenarioMetrics;
}): string[] {
  const { id, debts, metrics } = args;
  const factors: string[] = [];

  const anyUnknownCc = debts.some(
    (d) =>
      d.type === 'credit_card' &&
      d.balance > EPS &&
      (!d.creditCardBalanceKind || d.creditCardBalanceKind === 'unknown')
  );
  if (anyUnknownCc) {
    factors.push(
      'Card balance type is not set — the model uses a middle-ground assumption during 0% periods.'
    );
  }

  const anyHighApr = debts.some((d) => (d.standardApr ?? d.apr) >= 20);
  const anyPromoEndingSoon = debts.some((d) => {
    if (!d.interestFreeUntil) return false;
    const until = new Date(d.interestFreeUntil);
    if (Number.isNaN(until.getTime())) return false;
    const now = new Date();
    const months = (until.getTime() - now.getTime()) / (30.44 * 24 * 60 * 60 * 1000);
    return months > 0 && months < 6;
  });
  const multipleDebts = debts.filter((d) => d.balance > EPS).length >= 2;
  const minSum = debts.reduce((s, d) => s + Math.max(0, d.minimumPayment), 0);
  const principal = debts.reduce((s, d) => s + Math.max(0, d.balance), 0);
  const highMonthlyBurden = principal > EPS ? minSum / principal > 0.06 : false;

  if (anyHighApr) factors.push('One or more of your debts has a high interest rate.');
  if (anyPromoEndingSoon) factors.push('A 0% period may be ending soon.');
  if (multipleDebts && (id === 'consolidation' || id === 'combined')) {
    factors.push('You have multiple debts with different rates.');
  }
  if (highMonthlyBurden && (id === 'consolidation' || id === 'refinance')) {
    factors.push('Your monthly minimum payments are relatively high.');
  }

  if (metrics.interestSaved >= 100) {
    factors.push('This option reduces the total interest you pay in the model.');
  } else if (metrics.timeSavedMonths >= 1) {
    factors.push('This option shortens the payoff timeline in the model.');
  }

  // Cap to 3, keep non-duplicate signal.
  const uniq = Array.from(new Set(factors));
  return uniq.slice(0, 3);
}

/**
 * Produces a calm set of scenario cards (max 4 incl. baseline) across:
 * overpayment, roundups, combined, balance transfer / cash transfer, consolidation, refinance.
 * Ranked by interestSaved then monthsSaved versus baseline.
 */
export function computeMultiScenarioStrategy(
  params: ComputeMultiScenarioStrategyParams
): MultiScenarioResult | null {
  return computeMultiScenarioStrategyWithAudit(params).result;
}

/**
 * Same as {@link computeMultiScenarioStrategy} but also returns a full audit trail:
 * inputs, all generated scenarios, include/exclude decisions, and final output.
 */
export function computeMultiScenarioStrategyWithAudit(
  params: ComputeMultiScenarioStrategyParams
): ComputeMultiScenarioStrategyWithAuditResult {
  const {
    debts: rawDebts,
    asOfDate = new Date(),
    strategy = 'avalanche',
    strategyGoal,
    extraMonthly = 0,
    roundupsMonthly = 0,
    spareCashMonthly = 0,
    overpaymentStartDate,
    maxScenarios = 3,
  } = params;

  const debts = rawDebts.map((d) => ({ ...d })).filter((d) => d.balance > EPS);
  if (debts.length === 0) {
    return { result: null, audit: null };
  }

  const asOf = new Date(asOfDate.getTime());
  const principal0 = sumPrincipal(debts);

  const basePortfolio: DebtPortfolio = { debts, extraMonthlyPayment: 0, strategy };
  const basePlan = calculateRepaymentPlan(basePortfolio, {
    asOfDate: asOf,
    strategyGoal,
    assumeBalanceTransfers: false,
  });
  const baseMin = sumMinimums(debts);
  const baseCore = metricsFromPlan(basePlan, asOf, baseMin, principal0);
  const baselineMetrics = diffAgainstBaseline(baseCore.monthsToPayoff, baseCore.totalInterest, baseCore);
  const ccForKind = debts.filter((d) => d.type === 'credit_card' && d.balance > EPS);
  let baselineConfidence = 100;
  if (ccForKind.length > 0) {
    const allCcKnown = ccForKind.every(
      (d) => d.creditCardBalanceKind && d.creditCardBalanceKind !== 'unknown'
    );
    const anyCcUnknown = ccForKind.some(
      (d) => !d.creditCardBalanceKind || d.creditCardBalanceKind === 'unknown'
    );
    if (allCcKnown) baselineConfidence = Math.min(100, baselineConfidence + 10);
    else if (anyCcUnknown) baselineConfidence = Math.max(0, baselineConfidence - 5);
  }
  const baselineLevel: ConfidenceLevel =
    baselineConfidence >= 70 ? 'high' : baselineConfidence >= 40 ? 'medium' : 'low';
  const baseline: MultiScenarioCard = {
    id: 'baseline',
    title: 'Current plan',
    metrics: baselineMetrics,
    timeline: buildTimelineFromPlan(debts, basePlan),
    explanation: scenarioExplanation('baseline') + creditCardBalanceStructureNote(debts),
    recommendationReason: 'Baseline for comparison.',
    explanationFactors: explanationFactorsForScenario({
      id: 'baseline',
      debts,
      metrics: baselineMetrics,
    }),
    confidenceScore: baselineConfidence,
    confidenceLevel: baselineLevel,
    confidenceFactors: (() => {
      const f: string[] = ['Baseline reflects your inputs as given — no future behaviour is assumed.'];
      if (ccForKind.length > 0) {
        const allCcKnown = ccForKind.every(
          (d) => d.creditCardBalanceKind && d.creditCardBalanceKind !== 'unknown'
        );
        if (allCcKnown) f.push('Card balance types are confirmed.');
        else f.push('Card balance type is not set on at least one card — APR handling is an estimate.');
      }
      return f;
    })(),
  };

  const delayMonths = monthsDelayBeforeOverpayment(asOf, new Date((overpaymentStartDate ?? asOf).getTime()));
  const fixedExtra =
    Math.max(0, extraMonthly) + Math.max(0, spareCashMonthly);
  const roundups = Math.max(0, roundupsMonthly);

  const candidates: { id: ScenarioType; title: string }[] = [
    { id: 'roundups', title: roundups > EPS ? `Roundups (~£${Math.round(roundups)}/mo)` : 'Roundups' },
    { id: 'overpayment', title: fixedExtra > EPS ? `Overpay £${Math.round(fixedExtra)}/month` : 'Overpay' },
    { id: 'combined', title: roundups > EPS && fixedExtra > EPS ? `Roundups + £${Math.round(fixedExtra)}/mo` : 'Roundups + overpay' },
    { id: 'balance_transfer', title: 'Move card balance to 0% (model)' },
    { id: 'cash_transfer', title: 'Cash transfer offer (model)' },
    { id: 'consolidation', title: 'Combine debts into one loan (model)' },
    { id: 'refinance', title: 'Lower your interest rate (model)' },
  ];

  type Scored = { card: MultiScenarioCard; interestSaved: number; monthsSaved: number };
  const scored: Scored[] = [];
  const allScenarioCards: MultiScenarioCard[] = [];
  const decisions: Decision[] = [];

  const planOpts0 = { asOfDate: asOf, strategyGoal, assumeBalanceTransfers: false };

  const buildFromDebts = (
    id: ScenarioType,
    title: string,
    altDebts: Debt[],
    extra: number,
    delayedExtra: boolean
  ): MultiScenarioCard | null => {
    const portfolio: DebtPortfolio = { debts: altDebts, extraMonthlyPayment: 0, strategy };
    let plan: ReturnType<typeof calculateRepaymentPlan>;
    let monthlyOutflow: number | undefined;

    if (!delayedExtra || extra <= EPS || delayMonths <= 0) {
      plan = calculateRepaymentPlan({ ...portfolio, extraMonthlyPayment: extra }, planOpts0);
      monthlyOutflow = plan[0]?.totalPayment;
    } else {
      const phase1 = snapshotAfterMonths({ ...portfolio, extraMonthlyPayment: roundups }, delayMonths, asOf, strategyGoal);
      if (phase1.debts.length === 0) {
        plan = phase1.planSlice;
        monthlyOutflow = plan[0]?.totalPayment;
      } else {
        const phase2 = calculateRepaymentPlan(
          { debts: phase1.debts, extraMonthlyPayment: extra, strategy },
          { asOfDate: addMonthsClamped(asOf, phase1.monthsRun), strategyGoal }
        );
        plan = [...phase1.planSlice, ...phase2];
        monthlyOutflow = plan[0]?.totalPayment;
      }
    }

    if (plan.length === 0) return null;
    const core = metricsFromPlan(plan, asOf, monthlyOutflow, sumPrincipal(altDebts));
    const metrics = diffAgainstBaseline(baseline.metrics.monthsToPayoff, baseline.metrics.totalInterest, core);
    const factors = explanationFactorsForScenario({ id, debts: altDebts, metrics });
    const conf = confidenceFromScenario({ id, metrics, debts: altDebts });
    return {
      id,
      title,
      metrics,
      timeline: buildTimelineFromPlan(altDebts, plan),
      explanation:
        scenarioExplanationSentence(id, metrics) + creditCardBalanceStructureNote(altDebts),
      recommendationReason: recommendationReason(metrics),
      explanationFactors: factors,
      confidenceScore: conf.score,
      confidenceLevel: conf.level,
      confidenceFactors: conf.factors,
    };
  };

  // roundups
  if (roundups > EPS) {
    const c = buildFromDebts('roundups', candidates[0]!.title, debts, roundups, false);
    if (c) allScenarioCards.push(c);
    if (c && !c.metrics.veryLongRepaymentPeriod) {
      scored.push({ card: c, interestSaved: c.metrics.interestSaved, monthsSaved: c.metrics.timeSavedMonths });
    }
  }
  // overpayment (supports delayed start)
  if (fixedExtra > EPS) {
    const c = buildFromDebts('overpayment', candidates[1]!.title, debts, fixedExtra, true);
    if (c) allScenarioCards.push(c);
    if (c && !c.metrics.veryLongRepaymentPeriod) {
      scored.push({ card: c, interestSaved: c.metrics.interestSaved, monthsSaved: c.metrics.timeSavedMonths });
    }
  }
  // combined (roundups throughout; extra delayed)
  if (roundups > EPS || fixedExtra > EPS) {
    const c = buildFromDebts('combined', candidates[2]!.title, debts, roundups + fixedExtra, true);
    if (c) allScenarioCards.push(c);
    if (c && !c.metrics.veryLongRepaymentPeriod) {
      scored.push({ card: c, interestSaved: c.metrics.interestSaved, monthsSaved: c.metrics.timeSavedMonths });
    }
  }

  // balance transfer today (use stored assumptions if present)
  const btDebts = applyPromoTransferToCards(debts, asOf, {
    feePercent:
      debts.find((d) => d.type === 'credit_card')?.balanceTransferFeePercent ??
      RESTRUCTURE_V1_BT_FEE_PERCENT,
    durationMonths:
      debts.find((d) => d.type === 'credit_card')?.balanceTransferDurationMonths ??
      debts.find((d) => d.type === 'credit_card')?.balanceTransferPromoMonths ??
      RESTRUCTURE_V1_BT_PROMO_MONTHS,
    minPaymentPercent: debts.find((d) => d.type === 'credit_card')?.minimumPaymentPercent ?? 1,
    label: 'balance_transfer',
  });
  if (btDebts.some((d, i) => Math.abs(d.balance - debts[i]!.balance) > 0.02 || (d.interestFreeUntil ?? '') !== (debts[i]!.interestFreeUntil ?? ''))) {
    const c = buildFromDebts('balance_transfer', candidates[3]!.title, btDebts, 0, false);
    if (c) allScenarioCards.push(c);
    if (c && !c.metrics.veryLongRepaymentPeriod) {
      scored.push({ card: c, interestSaved: c.metrics.interestSaved, monthsSaved: c.metrics.timeSavedMonths });
    }
  } else {
    decisions.push({ scenarioId: 'balance_transfer', action: 'exclude', reason: 'No eligible credit card balances for a transfer in this model.' });
  }

  // cash transfer today (simple defaults)
  const cashDebts = applyPromoTransferToCards(debts, asOf, {
    feePercent: 3.5,
    durationMonths: 12,
    minPaymentPercent: 1,
    label: 'cash_transfer',
  });
  if (cashDebts.some((d, i) => Math.abs(d.balance - debts[i]!.balance) > 0.02 || (d.interestFreeUntil ?? '') !== (debts[i]!.interestFreeUntil ?? ''))) {
    const c = buildFromDebts('cash_transfer', candidates[4]!.title, cashDebts, 0, false);
    if (c) allScenarioCards.push(c);
    if (c && !c.metrics.veryLongRepaymentPeriod) {
      scored.push({ card: c, interestSaved: c.metrics.interestSaved, monthsSaved: c.metrics.timeSavedMonths });
    }
  } else {
    decisions.push({ scenarioId: 'cash_transfer', action: 'exclude', reason: 'No eligible credit card balances for a cash transfer in this model.' });
  }

  // consolidation
  const consol = consolidationLoanDebts(debts);
  if (consol) {
    const c = buildFromDebts('consolidation', candidates[5]!.title, consol, 0, false);
    if (c) allScenarioCards.push(c);
    if (c && !c.metrics.veryLongRepaymentPeriod) {
      scored.push({ card: c, interestSaved: c.metrics.interestSaved, monthsSaved: c.metrics.timeSavedMonths });
    }
  } else {
    decisions.push({ scenarioId: 'consolidation', action: 'exclude', reason: 'Not enough debts (or total balance too small) to model consolidation.' });
  }

  // refinance (~3pp cheaper)
  const hasMeaningfulRefi = debts.some((d) => (d.standardApr ?? d.apr) > 8);
  if (hasMeaningfulRefi) {
    const refiDebts = lowerAprDebts(debts);
    const cRefi = buildFromDebts('refinance', candidates[6]!.title, refiDebts, 0, false);
    if (cRefi) allScenarioCards.push(cRefi);
    if (cRefi && !cRefi.metrics.veryLongRepaymentPeriod) {
      scored.push({
        card: cRefi,
        interestSaved: cRefi.metrics.interestSaved,
        monthsSaved: cRefi.metrics.timeSavedMonths,
      });
    }
  } else {
    decisions.push({ scenarioId: 'refinance', action: 'exclude', reason: 'Rates are already low in this model; refinance is unlikely to help.' });
  }

  // Remove scenarios that are not better in either dimension.
  const filtered = scored.filter((s) => s.interestSaved > 0.5 || s.monthsSaved >= 1);
  for (const s of scored) {
    if (!(s.interestSaved > 0.5 || s.monthsSaved >= 1)) {
      decisions.push({ scenarioId: s.card.id, action: 'exclude', reason: 'Not materially better than baseline in this model.' });
    }
  }

  filtered.sort((a, b) => {
    if (b.interestSaved !== a.interestSaved) return b.interestSaved - a.interestSaved;
    return b.monthsSaved - a.monthsSaved;
  });

  const isPaymentScenario = (id: ScenarioType) =>
    id === 'overpayment' || id === 'roundups' || id === 'combined';
  const isRestructureScenario = (id: ScenarioType) =>
    id === 'balance_transfer' ||
    id === 'cash_transfer' ||
    id === 'consolidation' ||
    id === 'refinance';

  const selected: Scored[] = [];
  const bestPayment = filtered.find((s) => isPaymentScenario(s.card.id));
  const bestRestructure = filtered.find((s) => isRestructureScenario(s.card.id));
  if (bestPayment) selected.push(bestPayment);
  if (bestRestructure && !selected.some((x) => x.card.id === bestRestructure.card.id)) {
    selected.push(bestRestructure);
  }

  for (const s of filtered) {
    if (selected.length >= Math.max(0, Math.min(maxScenarios, 4))) break;
    if (selected.some((x) => x.card.id === s.card.id)) continue;
    selected.push(s);
  }

  const top = selected.slice(0, Math.max(0, Math.min(maxScenarios, 4)));

  const shown = top.map((t) => t.card);
  for (const s of shown) {
    decisions.push({ scenarioId: s.id, action: 'include', reason: 'Ranked among the strongest scenarios while keeping the list short.' });
  }

  const shownIds = new Set(shown.map((s) => s.id));
  const hidden = allScenarioCards
    .filter((s) => !shownIds.has(s.id))
    .map((s) => s.id);

  const audit: AuditRecord = {
    timestamp: new Date().toISOString(),
    inputs: {
      debts: debts.map((d) => ({ ...d })),
      goal: strategyGoal ?? 'reduce_time',
      extraMonthly: Math.max(0, extraMonthly),
      roundups,
      spareCashMonthly: Math.max(0, spareCashMonthly),
    },
    baseline: {
      monthsToPayoff: baseline.metrics.monthsToPayoff,
      totalInterest: baseline.metrics.totalInterest,
    },
    scenarios: allScenarioCards.map((s) => ({
      id: s.id,
      title: s.title,
      metrics: s.metrics,
      explanation: s.explanation,
      recommendationReason: s.recommendationReason,
      explanationFactors: s.explanationFactors,
      confidenceScore: s.confidenceScore,
      confidenceLevel: s.confidenceLevel,
      confidenceFactors: s.confidenceFactors,
    })),
    decisions,
    output: {
      shown: shown.map((s) => s.id),
      hidden,
    },
  };

  return {
    result: {
      asOf,
      baseline,
      scenarios: shown,
    },
    audit,
  };
}

export type DebtRestructurePreviewId =
  | 'balance_transfer'
  | 'consolidation'
  | 'refinance';

export type DebtRestructurePreview = {
  id: DebtRestructurePreviewId;
  /** True when this structure is modelled for your debts (still illustrative). */
  applicable: boolean;
  title: string;
  shortExplanation: string;
  estimatedSavingsLine: string;
  monthlyPayment: number | null;
  monthsToPayoff: number | null;
  totalInterest: number | null;
  detailNote?: string;
};

/**
 * v1 debt restructure previews for dashboard/education — no live products.
 * Uses the same engine assumptions as balance transfer / consolidation / refinance scenarios.
 */
export function computeDebtRestructurePreviews(
  rawDebts: Debt[],
  options?: { asOfDate?: Date; strategyGoal?: StrategyGoal }
): DebtRestructurePreview[] {
  const asOf = options?.asOfDate ?? new Date();
  const strategyGoal = options?.strategyGoal ?? 'reduce_time';
  const debts = rawDebts.map((d) => ({ ...d })).filter((d) => d.balance > EPS);
  if (debts.length === 0) return [];

  const strategy: DebtPortfolio['strategy'] = 'avalanche';
  const basePortfolio: DebtPortfolio = { debts, extraMonthlyPayment: 0, strategy };
  const basePlan = calculateRepaymentPlan(basePortfolio, {
    asOfDate: asOf,
    strategyGoal,
    assumeBalanceTransfers: false,
  });
  const principal0 = sumPrincipal(debts);
  const baseMin = sumMinimums(debts);
  const baseCore = metricsFromPlan(basePlan, asOf, baseMin, principal0);
  const planOpts0 = { asOfDate: asOf, strategyGoal, assumeBalanceTransfers: false };

  function previewFromAlt(
    altDebts: Debt[],
    id: DebtRestructurePreviewId,
    title: string,
    shortExplanation: string,
    applicable: boolean,
    detailNote?: string
  ): DebtRestructurePreview {
    if (!applicable) {
      return {
        id,
        applicable: false,
        title,
        shortExplanation,
        estimatedSavingsLine:
          detailNote ?? 'Not shown in this model for your current debts.',
        monthlyPayment: null,
        monthsToPayoff: null,
        totalInterest: null,
        detailNote,
      };
    }
    const port: DebtPortfolio = { debts: altDebts, extraMonthlyPayment: 0, strategy };
    const plan = calculateRepaymentPlan(port, planOpts0);
    if (plan.length === 0) {
      return {
        id,
        applicable: false,
        title,
        shortExplanation,
        estimatedSavingsLine: 'Could not simulate this structure.',
        monthlyPayment: null,
        monthsToPayoff: null,
        totalInterest: null,
      };
    }
    const p0 = sumPrincipal(altDebts);
    const core = metricsFromPlan(plan, asOf, plan[0]?.totalPayment, p0);
    const m = diffAgainstBaseline(baseCore.monthsToPayoff, baseCore.totalInterest, core);
    const pounds = Math.round(Math.max(0, m.interestSaved));
    const monthsSv = Math.round(Math.max(0, m.timeSavedMonths));
    let estimatedSavingsLine = '';
    if (pounds >= 25 && monthsSv >= 1) {
      estimatedSavingsLine = `Illustrative: up to ~£${pounds} less interest, ~${monthsSv} months sooner vs your current plan`;
    } else if (pounds >= 25) {
      estimatedSavingsLine = `Illustrative: up to ~£${pounds} less interest vs your current plan`;
    } else if (monthsSv >= 1) {
      estimatedSavingsLine = `Illustrative: ~${monthsSv} months sooner vs your current plan`;
    } else {
      estimatedSavingsLine =
        'Small change in this illustrative model — open Strategy for the full comparison.';
    }
    return {
      id,
      applicable: true,
      title,
      shortExplanation,
      estimatedSavingsLine,
      monthlyPayment: m.monthlyPayment ?? null,
      monthsToPayoff: m.monthsToPayoff,
      totalInterest: Math.round(m.totalInterest * 100) / 100,
    };
  }

  const out: DebtRestructurePreview[] = [];

  const btDebts = applyPromoTransferToCards(debts, asOf, {
    feePercent: RESTRUCTURE_V1_BT_FEE_PERCENT,
    durationMonths: RESTRUCTURE_V1_BT_PROMO_MONTHS,
    minPaymentPercent: 2,
    label: 'balance_transfer',
  });
  const btApplies = btDebts.some(
    (d, i) =>
      Math.abs(d.balance - debts[i]!.balance) > 0.02 ||
      (d.interestFreeUntil ?? '') !== (debts[i]!.interestFreeUntil ?? '')
  );
  out.push(
    previewFromAlt(
      btDebts,
      'balance_transfer',
      'Balance transfer (0% promo)',
      `0% for about ${RESTRUCTURE_V1_BT_PROMO_MONTHS} months with ~${RESTRUCTURE_V1_BT_FEE_PERCENT}% fee on the transferred balance in this model, then your usual rate if anything remains.`,
      btApplies,
      'No eligible card met the demo threshold (balance/APR).'
    )
  );

  const consol = consolidationLoanDebts(debts);
  out.push(
    consol
      ? previewFromAlt(
          consol,
          'consolidation',
          'Consolidation loan',
          'One fixed payment replacing multiple debts, at an illustrative rate derived from your weighted APR (conservative).',
          true
        )
      : {
          id: 'consolidation',
          applicable: false,
          title: 'Consolidation loan',
          shortExplanation:
            'Roll multiple debts into one loan with a single monthly payment.',
          estimatedSavingsLine:
            'Needs at least two debts and enough combined balance to model here.',
          monthlyPayment: null,
          monthsToPayoff: null,
          totalInterest: null,
          detailNote: 'Add another debt to preview consolidation.',
        }
  );

  const hasMeaningfulRefi = debts.some((d) => (d.standardApr ?? d.apr) > 8);
  if (hasMeaningfulRefi) {
    const refiDebts = lowerAprDebts(debts);
    out.push(
      previewFromAlt(
        refiDebts,
        'refinance',
        'Lower-rate refinance',
        `Illustrative APRs reduced by about ${Math.round((1 - RESTRUCTURE_V1_REFINANCE_APR_FACTOR) * 100)}% in this model (with a sensible floor).`,
        true
      )
    );
  } else {
    out.push({
      id: 'refinance',
      applicable: false,
      title: 'Lower-rate refinance',
      shortExplanation:
        'Same debts at lower APRs — illustrative only, no lender checks.',
      estimatedSavingsLine:
        'Your modelled rates are already relatively low; less room here.',
      monthlyPayment: null,
      monthsToPayoff: null,
      totalInterest: null,
      detailNote: 'Most useful when APRs are higher.',
    });
  }

  return out;
}
