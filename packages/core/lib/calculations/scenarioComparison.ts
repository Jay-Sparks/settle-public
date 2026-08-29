import type { Debt, DebtPortfolio } from '../../types/debt';
import type { StrategyGoal } from './strategyGoals';
import {
  calculateRepaymentPlan,
  REPAYMENT_SIMULATION_MAX_MONTHS,
  type RepaymentPlan,
} from './strategy';
import { buildTimelineFromPlan } from './timelineUtils';
import type { MonthlySnapshot } from './timelineUtils';

const EPS = 0.01;

/** Max total interest shown vs starting principal (sanity rail for display). */
const MAX_INTEREST_TO_PRINCIPAL_RATIO = 3;

/**
 * True when the plan stopped because the month cap was hit while debt remained.
 */
export function planHitSimulatedCap(
  plan: RepaymentPlan,
  maxMonths: number = REPAYMENT_SIMULATION_MAX_MONTHS
): boolean {
  if (plan.length < maxMonths) return false;
  const last = plan[plan.length - 1];
  const remaining = last.payments.reduce((s, p) => s + p.remainingBalance, 0);
  return remaining > EPS;
}

export function applyInterestSanityCap(
  totalInterest: number,
  initialPrincipal: number
): number {
  if (initialPrincipal <= EPS || !Number.isFinite(initialPrincipal)) {
    return Math.round(totalInterest * 100) / 100;
  }
  const cap = initialPrincipal * MAX_INTEREST_TO_PRINCIPAL_RATIO;
  const v = Math.min(totalInterest, cap);
  return Math.round(v * 100) / 100;
}

function sumInitialPrincipal(debts: Debt[]): number {
  return debts.reduce((s, d) => s + Math.max(0, d.balance), 0);
}

export { amortizingMonthlyPayment } from './amortization';

export type ScenarioMetrics = {
  payoffDate: string;
  /** Interest accrued plus modelled balance-transfer fees (for display as total cost). */
  totalInterest: number;
  /** Portion of totalInterest from simulated transfer fees (optional breakdown). */
  transferFeesTotal?: number;
  monthsToPayoff: number;
  monthlyPayment?: number;
  timeSavedMonths: number;
  interestSaved: number;
  /** Simulation stopped at the month cap with debt still outstanding (see total balance in last month). */
  veryLongRepaymentPeriod?: boolean;
};

export type ScenarioCardModel = {
  id: string;
  title: string;
  metrics: ScenarioMetrics;
  explanation: string;
};

export type ScenarioTimelines = {
  baseline: MonthlySnapshot[];
  overpay: MonthlySnapshot[];
  roundupsOnly: MonthlySnapshot[];
  roundupsPlusOverpay: MonthlySnapshot[];
};

export type BalanceTransferMarker = { month: number; debtId: string };

export type StrategyScenariosResult = {
  asOf: Date;
  baseline: ScenarioCardModel;
  overpayMonthly: ScenarioCardModel;
  roundupsOnly: ScenarioCardModel;
  roundupsPlusOverpay: ScenarioCardModel;
  /** Timelines for charting total debt vs time (baseline vs selected scenario). */
  timelines: ScenarioTimelines;
  /** Months when a modelled balance transfer occurred (for chart annotations). */
  balanceTransferMarkers: {
    baseline: BalanceTransferMarker[];
    overpay: BalanceTransferMarker[];
    roundupsOnly: BalanceTransferMarker[];
    roundupsPlusOverpay: BalanceTransferMarker[];
  };
};

function addMonthsClamped(start: Date, monthsToAdd: number): Date {
  const d = new Date(start.getTime());
  const day = d.getDate();
  d.setMonth(d.getMonth() + monthsToAdd);
  if (d.getDate() < day) d.setDate(0);
  return d;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function formatScenarioStartMonth(d: Date): string {
  return `${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Whole months of simulation before fixed monthly overpayments apply.
 * Same calendar day or earlier → no delay.
 */
export function monthsDelayBeforeOverpayment(
  asOf: Date,
  overpaymentStart: Date
): number {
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

export function totalInterestFromPlan(plan: RepaymentPlan): number {
  return plan.reduce(
    (sum, month) =>
      sum +
      month.payments.reduce((inner, p) => inner + p.interestPaid, 0),
    0
  );
}

export function totalTransferFeesFromPlan(plan: RepaymentPlan): number {
  let sum = 0;
  for (const m of plan) {
    for (const e of m.events ?? []) {
      if (e.type === 'balance_transfer') {
        sum += e.feeAmount;
      }
    }
  }
  return Math.round(sum * 100) / 100;
}

function extractBalanceTransferMarkers(plan: RepaymentPlan): BalanceTransferMarker[] {
  const out: BalanceTransferMarker[] = [];
  for (const m of plan) {
    for (const e of m.events ?? []) {
      if (e.type === 'balance_transfer') {
        out.push({ month: m.month, debtId: e.debtId });
      }
    }
  }
  return out;
}

function payoffDateIso(start: Date, monthsToPayoff: number): string {
  if (monthsToPayoff <= 0) return start.toISOString();
  return addMonthsClamped(start, monthsToPayoff - 1).toISOString();
}

function metricsFromPlan(
  plan: RepaymentPlan,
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
    payoffDate: payoffDateIso(start, months),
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
    interestSaved:
      Math.round((baseInterest - row.totalInterest) * 100) / 100,
  };
}

function sumMinimums(debts: Debt[]): number {
  return debts.reduce((s, d) => s + Math.max(0, d.minimumPayment), 0);
}

/**
 * Run `months` months of simulation with `extraMonthly`, then return updated debts + interest in that window.
 */
function snapshotAfterMonths(
  portfolio: DebtPortfolio,
  months: number,
  asOf: Date,
  strategyGoal?: StrategyGoal
): { debts: Debt[]; interestInPhase: number; monthsRun: number } {
  const plan = calculateRepaymentPlan(portfolio, {
    asOfDate: asOf,
    strategyGoal,
  });
  if (months <= 0 || plan.length === 0) {
    return {
      debts: portfolio.debts.map((d) => ({ ...d })),
      interestInPhase: 0,
      monthsRun: 0,
    };
  }
  const run = Math.min(months, plan.length);
  let interestInPhase = 0;
  for (let i = 0; i < run; i++) {
    interestInPhase += plan[i].payments.reduce(
      (s, p) => s + p.interestPaid,
      0
    );
  }
  const last = plan[run - 1];
  const bal = new Map(
    last.payments.map((p) => [p.debtId, p.remainingBalance])
  );
  const debts = portfolio.debts
    .map((d) => ({
      ...d,
      balance: Math.round(Math.max(0, bal.get(d.id) ?? 0) * 100) / 100,
    }))
    .filter((d) => d.balance > EPS);
  return {
    debts,
    interestInPhase: Math.round(interestInPhase * 100) / 100,
    monthsRun: run,
  };
}

export type ComputeStrategyScenariosParams = {
  debts: Debt[];
  strategy?: DebtPortfolio['strategy'];
  asOfDate?: Date;
  /** When set, extra allocation uses goal-aware ordering. */
  strategyGoal?: StrategyGoal;
  /** Fixed extra paid monthly once `overpaymentStartDate` is reached (roundups unchanged before then). */
  extraMonthly: number;
  /** Passive roundup contribution estimate (e.g. from transactions). When 0, roundups-only = baseline. */
  roundupsMonthly?: number;
  /**
   * Calendar date when fixed monthly overpayments begin. Before this, the model pays minimums only
   * in overpay scenarios (and roundups-only in roundups + overpay). Defaults to `asOfDate` (immediate).
   */
  overpaymentStartDate?: Date;
};

/**
 * Baseline = no extra. Other scenarios use the same avalanche/snowball engine.
 */
export function computeStrategyScenarios(
  params: ComputeStrategyScenariosParams
): StrategyScenariosResult | null {
  const {
    debts: rawDebts,
    strategy = 'avalanche',
    asOfDate = new Date(),
    strategyGoal,
    extraMonthly,
    roundupsMonthly = 0,
    overpaymentStartDate,
  } = params;

  const debts = rawDebts
    .map((d) => ({ ...d }))
    .filter((d) => d.balance > EPS);

  if (debts.length === 0) {
    return null;
  }

  const initialPrincipal = sumInitialPrincipal(debts);
  const asOf = new Date(asOfDate.getTime());
  const planOpts = { asOfDate: asOf, strategyGoal };
  const basePortfolio: DebtPortfolio = {
    debts,
    extraMonthlyPayment: 0,
    strategy,
  };

  const basePlan = calculateRepaymentPlan(basePortfolio, planOpts);
  const baseMin = sumMinimums(debts);
  const baseCore = metricsFromPlan(basePlan, asOf, baseMin, initialPrincipal);
  const baselineMetrics: ScenarioMetrics = {
    ...baseCore,
    timeSavedMonths: 0,
    interestSaved: 0,
  };

  const baseline: ScenarioCardModel = {
    id: 'baseline',
    title: 'Current plan',
    metrics: baselineMetrics,
    explanation: baselineMetrics.veryLongRepaymentPeriod
      ? 'Minimum payments only in this model. The simulation reached the 600-month safety cap — debt may still be outstanding; figures are illustrative.'
      : 'Minimum payments only, with extra set to zero. This is the baseline the other scenarios compare to.',
  };

  const overpaymentStart = new Date(
    (overpaymentStartDate ?? asOfDate).getTime()
  );
  const delayMonths = monthsDelayBeforeOverpayment(asOf, overpaymentStart);
  const fixedExtra = Math.max(0, extraMonthly);

  // --- Overpay monthly (fixed extra starts at `overpaymentStart`) ---
  let overPlan: RepaymentPlan;
  let overpayCoreRaw: Omit<ScenarioMetrics, 'timeSavedMonths' | 'interestSaved'>;
  if (delayMonths <= 0 || fixedExtra <= EPS) {
    overPlan = calculateRepaymentPlan(
      { ...basePortfolio, extraMonthlyPayment: fixedExtra },
      planOpts
    );
    overpayCoreRaw = metricsFromPlan(
      overPlan,
      asOf,
      baseMin + fixedExtra,
      initialPrincipal
    );
  } else {
    const phase1 = snapshotAfterMonths(
      basePortfolio,
      delayMonths,
      asOf,
      strategyGoal
    );
    if (phase1.debts.length === 0) {
      overPlan = basePlan.slice(0, phase1.monthsRun);
      overpayCoreRaw = metricsFromPlan(
        overPlan,
        asOf,
        baseMin,
        initialPrincipal
      );
    } else {
      const phase2 = calculateRepaymentPlan(
        {
          debts: phase1.debts,
          extraMonthlyPayment: fixedExtra,
          strategy,
        },
        {
          asOfDate: addMonthsClamped(asOf, phase1.monthsRun),
          strategyGoal,
        }
      );
      overPlan = [...basePlan.slice(0, phase1.monthsRun), ...phase2];
      const min2 = sumMinimums(phase1.debts);
      overpayCoreRaw = metricsFromPlan(
        overPlan,
        asOf,
        min2 + fixedExtra,
        initialPrincipal
      );
    }
  }

  const overpayMonthly: ScenarioCardModel = {
    id: 'overpay',
    title:
      fixedExtra > EPS && delayMonths > 0
        ? `Overpay £${Math.round(fixedExtra)}/month from ${formatScenarioStartMonth(overpaymentStart)}`
        : fixedExtra > EPS
          ? `Overpay £${Math.round(fixedExtra)}/month`
          : 'Overpay monthly',
    metrics: diffAgainstBaseline(
      baselineMetrics.monthsToPayoff,
      baselineMetrics.totalInterest,
      overpayCoreRaw
    ),
    explanation:
      fixedExtra <= EPS
        ? 'Set an extra monthly amount above to see how steady overpayments change the outcome.'
        : delayMonths > 0
          ? 'Fixed extra payments begin from the date you chose; until then this model uses minimum payments only.'
          : 'Adding extra payments reduces total interest and usually shortens the repayment period in this model.',
  };

  // --- Roundups only ---
  const roundupExtra = Math.max(0, roundupsMonthly);
  const roundupsPlan = calculateRepaymentPlan(
    { ...basePortfolio, extraMonthlyPayment: roundupExtra },
    planOpts
  );
  const roundupsCore = metricsFromPlan(
    roundupsPlan,
    asOf,
    baseMin + roundupExtra,
    initialPrincipal
  );
  const roundupsOnly: ScenarioCardModel = {
    id: 'roundups',
    title:
      roundupExtra > EPS
        ? `Use roundups (~£${Math.round(roundupExtra)}/month)`
        : 'Roundups only',
    metrics: diffAgainstBaseline(
      baselineMetrics.monthsToPayoff,
      baselineMetrics.totalInterest,
      roundupsCore
    ),
    explanation:
      roundupExtra > EPS
        ? 'Spare change from spending goes toward debt. No fixed overpayment required.'
        : 'Connect your bank to see estimated roundups from your transactions.',
  };

  // --- Roundups + overpay (fixed extra starts at `overpaymentStart`; roundups apply throughout) ---
  const combinedExtra = roundupExtra + fixedExtra;
  let roundupsOverPlan: RepaymentPlan;
  let roundupsOverCoreRaw: Omit<
    ScenarioMetrics,
    'timeSavedMonths' | 'interestSaved'
  >;
  if (delayMonths <= 0 || fixedExtra <= EPS) {
    roundupsOverPlan = calculateRepaymentPlan(
      { ...basePortfolio, extraMonthlyPayment: combinedExtra },
      planOpts
    );
    roundupsOverCoreRaw = metricsFromPlan(
      roundupsOverPlan,
      asOf,
      baseMin + combinedExtra,
      initialPrincipal
    );
  } else {
    const phase1 = snapshotAfterMonths(
      { ...basePortfolio, extraMonthlyPayment: roundupExtra },
      delayMonths,
      asOf,
      strategyGoal
    );
    if (phase1.debts.length === 0) {
      const partial = calculateRepaymentPlan(
        { ...basePortfolio, extraMonthlyPayment: roundupExtra },
        planOpts
      );
      roundupsOverPlan = partial.slice(0, phase1.monthsRun);
      roundupsOverCoreRaw = metricsFromPlan(
        roundupsOverPlan,
        asOf,
        baseMin + roundupExtra,
        initialPrincipal
      );
    } else {
      const phase2 = calculateRepaymentPlan(
        {
          debts: phase1.debts,
          extraMonthlyPayment: combinedExtra,
          strategy,
        },
        {
          asOfDate: addMonthsClamped(asOf, phase1.monthsRun),
          strategyGoal,
        }
      );
      const roundupsOnlyPlan = calculateRepaymentPlan(
        { ...basePortfolio, extraMonthlyPayment: roundupExtra },
        planOpts
      );
      roundupsOverPlan = [
        ...roundupsOnlyPlan.slice(0, phase1.monthsRun),
        ...phase2,
      ];
      const min2 = sumMinimums(phase1.debts);
      roundupsOverCoreRaw = metricsFromPlan(
        roundupsOverPlan,
        asOf,
        min2 + combinedExtra,
        initialPrincipal
      );
    }
  }

  const roundupsPlusOverpay: ScenarioCardModel = {
    id: 'roundups-plus-overpay',
    title:
      roundupExtra > EPS && fixedExtra > EPS && delayMonths > 0
        ? `Roundups + £${Math.round(fixedExtra)}/mo from ${formatScenarioStartMonth(overpaymentStart)}`
        : roundupExtra > EPS && fixedExtra > EPS
          ? `Roundups + £${Math.round(fixedExtra)}/mo`
          : roundupExtra > EPS
            ? 'Roundups + overpay'
            : 'Roundups + overpay',
    metrics: diffAgainstBaseline(
      baselineMetrics.monthsToPayoff,
      baselineMetrics.totalInterest,
      roundupsOverCoreRaw
    ),
    explanation:
      delayMonths > 0 && fixedExtra > EPS
        ? 'Roundups apply from the start; the fixed extra begins from the date you chose.'
        : 'Combine roundups with a fixed monthly overpayment for maximum impact.',
  };

  const timelines: ScenarioTimelines = {
    baseline: buildTimelineFromPlan(debts, basePlan),
    overpay: buildTimelineFromPlan(debts, overPlan),
    roundupsOnly: buildTimelineFromPlan(debts, roundupsPlan),
    roundupsPlusOverpay: buildTimelineFromPlan(debts, roundupsOverPlan),
  };

  const balanceTransferMarkers = {
    baseline: extractBalanceTransferMarkers(basePlan),
    overpay: extractBalanceTransferMarkers(overPlan),
    roundupsOnly: extractBalanceTransferMarkers(roundupsPlan),
    roundupsPlusOverpay: extractBalanceTransferMarkers(roundupsOverPlan),
  };

  return {
    asOf,
    baseline,
    overpayMonthly,
    roundupsOnly,
    roundupsPlusOverpay,
    timelines,
    balanceTransferMarkers,
  };
}
