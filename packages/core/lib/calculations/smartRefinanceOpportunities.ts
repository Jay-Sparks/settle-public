/**
 * Smart Refinance Opportunities — safe, bounded 0% balance-transfer coaching.
 *
 * Complements (does not replace) {@link computeMultiScenarioStrategy} / repayment engine:
 * this module is a transparent, user-facing calculator with explicit guardrails.
 *
 * Principles:
 * - Default transfer amount is conservative (never 100% of eligible balance unless it equals the safe cap).
 * - Savings are understated vs aggressive models: interest "avoided" uses a simple high-water mark.
 * - Lifecycle scenarios expose fees stacking and rollover risk.
 */

import type { Debt } from '../../types/debt';
import { effectiveAprForDebt } from './effectiveApr';

const DEFAULT_APR_THRESHOLD = 5;
const DEFAULT_PROMO_MONTHS = 18;
const DEFAULT_SAFETY_FACTOR = 0.8;
const DEFAULT_BT_FEE = 0.03;
/** Default to ~70% of the mathematical safe cap — avoids pushing "max out" behaviour. */
const DEFAULT_TRANSFER_FRACTION_OF_SAFE_CAP = 0.7;
const MIN_SURPLUS_TO_SHOW = 1;
const EPS = 0.01;

export type CreditScoreBand = 'low' | 'medium' | 'high';

export type SmartRefinanceDebtInput = {
  id: string;
  name: string;
  type: Debt['type'];
  balance: number;
  apr: number;
  minimumPayment: number;
  interestFreeUntil?: string | null;
  promotionalApr?: number | null;
  standardApr?: number | null;
  creditCardBalanceKind?: Debt['creditCardBalanceKind'];
};

export type SmartRefinanceInputs = {
  debts: SmartRefinanceDebtInput[];
  monthlyIncome: number;
  monthlyExpenses: number;
  /** Optional liquid savings — informational only for copy, not required for maths */
  currentSavings?: number;
  creditScoreBand?: CreditScoreBand;
  /** Simulation date (defaults to now) */
  asOf?: Date;
  constants?: {
    aprThresholdPercent?: number;
    promoPeriodMonths?: number;
    safetyFactor?: number;
    balanceTransferFeeRate?: number;
    /** Shorter assumed follow-on promo if a second transfer is needed */
    secondPromoMonths?: number;
    /** Revert APR after promo if not cleared — defaults from target card */
    revertAprPercent?: number;
  };
  /**
   * Optional explicit transfer to model (e.g. slider). If omitted, a safe default is used.
   */
  transferAmount?: number;
};

export type RiskLevel = 'low' | 'medium' | 'high';

export type SmartRefinanceRecommendation = {
  transferAmount: number;
  monthlyPaymentRequired: number;
  promoPeriodMonths: number;
  estimatedSavings: number;
  transferFee: number;
  riskLevel: RiskLevel;
};

export type SmartRefinanceComparison = {
  currentInterest: number;
  interestWithTransfer: number;
};

export type LifecycleScenarioName =
  | 'ideal'
  | 'rollover_once'
  | 'rollover_multiple';

export type LifecycleScenarioRow = {
  name: LifecycleScenarioName;
  transfers: number;
  totalCost: number;
  savings: number;
  risk?: 'high';
  remainingBalanceAfterPromo?: number;
  totalFeesPaid?: number;
  totalInterestIfFailed?: number;
};

export type SmartRefinanceResult = {
  eligible: boolean;
  reason?: string;
  recommendation: SmartRefinanceRecommendation | null;
  comparison: SmartRefinanceComparison | null;
  messages: string[];
  scenarios: LifecycleScenarioRow[];
  /** 0–1 higher = more likely rollover if payments slip */
  rolloverLikelihood: number;
  surplus: number;
  safeMonthlyRepayment: number;
  maxSafeTransferAmount: number;
  /** Suggested starting point for UI slider */
  defaultTransferAmount: number;
  sliderMin: number;
  sliderMax: number;
  targetDebtId: string | null;
  targetAprPercent: number;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toDebt(d: SmartRefinanceDebtInput): Debt {
  return {
    id: d.id,
    name: d.name,
    balance: d.balance,
    apr: d.apr,
    minimumPayment: d.minimumPayment,
    type: d.type,
    interestFreeUntil: d.interestFreeUntil ?? undefined,
    promotionalApr: d.promotionalApr ?? undefined,
    standardApr: d.standardApr ?? undefined,
    creditCardBalanceKind: d.creditCardBalanceKind,
  };
}

function sumMinimums(inputs: SmartRefinanceDebtInput[]): number {
  return inputs.reduce((s, d) => s + Math.max(0, d.minimumPayment), 0);
}

/** Conservative cap on new 0% limit when we have no bureau data */
function creditLimitCap(band: CreditScoreBand | undefined): number {
  if (band === 'low') return 3000;
  if (band === 'high') return 10_000;
  return 6000;
}

/**
 * Simple interest accrued if the slice stayed at full balance each month (upper bound on "cost of not transferring").
 */
function approximateInterestIfNoTransfer(
  balanceSlice: number,
  annualAprPercent: number,
  months: number
): number {
  if (balanceSlice <= EPS || months <= 0) return 0;
  const monthlyRate = annualAprPercent / 100 / 12;
  let total = 0;
  let bal = balanceSlice;
  for (let m = 0; m < months; m++) {
    const interest = bal * monthlyRate;
    total += interest;
    // Minimum-only style: pay at least interest (simplified — stabilises balance)
    bal = Math.max(0, bal - Math.max(0, interest * 0.1));
  }
  return round2(total);
}

function riskFromRatio(requiredMonthly: number, surplus: number): RiskLevel {
  if (surplus <= EPS) return 'high';
  const ratio = requiredMonthly / surplus;
  if (ratio <= 0.5) return 'low';
  if (ratio <= 0.8) return 'medium';
  return 'high';
}

function rolloverLikelihoodFromInputs(args: {
  repaymentToRequiredRatio: number;
  surplus: number;
  requiredMonthly: number;
  band?: CreditScoreBand;
}): number {
  let x = 0.35;
  if (args.repaymentToRequiredRatio >= 1.05) x -= 0.2;
  else if (args.repaymentToRequiredRatio < 0.85) x += 0.25;
  if (args.surplus < args.requiredMonthly * 1.2) x += 0.15;
  if (args.band === 'low') x += 0.12;
  if (args.band === 'high') x -= 0.08;
  return Math.min(0.95, Math.max(0.05, x));
}

/**
 * Analyse balance-transfer opportunity for the highest-APR eligible credit card slice.
 */
export function analyzeSmartRefinance(
  raw: SmartRefinanceInputs
): SmartRefinanceResult {
  const asOf = raw.asOf ?? new Date();
  const aprThreshold = raw.constants?.aprThresholdPercent ?? DEFAULT_APR_THRESHOLD;
  const promoM = raw.constants?.promoPeriodMonths ?? DEFAULT_PROMO_MONTHS;
  const secondPromo =
    raw.constants?.secondPromoMonths ?? Math.max(6, Math.floor(promoM * 0.65));
  const safety = raw.constants?.safetyFactor ?? DEFAULT_SAFETY_FACTOR;
  const feeRate = raw.constants?.balanceTransferFeeRate ?? DEFAULT_BT_FEE;

  const totalMin = sumMinimums(raw.debts);
  const surplus = round2(
    raw.monthlyIncome - raw.monthlyExpenses - totalMin
  );

  const empty = (reason: string): SmartRefinanceResult => ({
    eligible: false,
    reason,
    recommendation: null,
    comparison: null,
    messages: [reason],
    scenarios: [],
    rolloverLikelihood: 0,
    surplus,
    safeMonthlyRepayment: round2(Math.max(0, surplus * safety)),
    maxSafeTransferAmount: 0,
    defaultTransferAmount: 0,
    sliderMin: 0,
    sliderMax: 0,
    targetDebtId: null,
    targetAprPercent: 0,
  });

  if (surplus < MIN_SURPLUS_TO_SHOW) {
    return empty(
      'Not enough monthly surplus after minimums to model a safe balance transfer.'
    );
  }

  let best: {
    debt: SmartRefinanceDebtInput;
    effApr: number;
    revertApr: number;
  } | null = null;

  for (const d of raw.debts) {
    if (d.type !== 'credit_card') continue;
    if (d.balance <= EPS) continue;
    const debt = toDebt(d);
    const eff = effectiveAprForDebt(debt, asOf);
    const revert = Math.max(d.standardApr ?? d.apr, d.apr);
    if (eff <= aprThreshold) continue;
    if (!best || eff > best.effApr) {
      best = { debt: d, effApr: eff, revertApr: revert };
    }
  }

  if (!best) {
    return empty(
      `No credit card debt above ${aprThreshold}% APR (or all are in low-rate / promo windows we can model here).`
    );
  }

  const safeMonthly = Math.max(0, surplus * safety);
  const capFromCredit = creditLimitCap(raw.creditScoreBand);
  const pool = Math.min(best.debt.balance, capFromCredit);

  /** Max transfer such that (T*(1+fee)) / promoMonths <= safeMonthly */
  const maxFromCapacity =
    safeMonthly > EPS ? (safeMonthly * promoM) / (1 + feeRate) : 0;
  const maxSafeTransfer = round2(Math.min(pool, maxFromCapacity));

  if (maxSafeTransfer <= EPS) {
    return empty(
      'Your safe monthly capacity is too low to clear a balance transfer within the promo period — we are not showing a recommendation.'
    );
  }

  const defaultT = round2(
    Math.min(
      maxSafeTransfer,
      Math.max(EPS, maxSafeTransfer * DEFAULT_TRANSFER_FRACTION_OF_SAFE_CAP)
    )
  );

  const T =
    raw.transferAmount != null && Number.isFinite(raw.transferAmount)
      ? round2(
          Math.max(
            0,
            Math.min(raw.transferAmount, maxSafeTransfer, best.debt.balance)
          )
        )
      : defaultT;

  return projectTransferAmount(
    {
      ...raw,
      transferAmount: T,
    },
    {
      target: best,
      maxSafeTransfer,
      defaultTransferAmount: defaultT,
      safeMonthly,
      surplus,
      promoM,
      secondPromo,
      feeRate,
    }
  );
}

type ProjectCtx = {
  target: {
    debt: SmartRefinanceDebtInput;
    effApr: number;
    revertApr: number;
  };
  maxSafeTransfer: number;
  defaultTransferAmount: number;
  safeMonthly: number;
  surplus: number;
  promoM: number;
  secondPromo: number;
  feeRate: number;
};

function projectTransferAmount(
  raw: SmartRefinanceInputs,
  ctx: ProjectCtx
): SmartRefinanceResult {
  const { target, maxSafeTransfer, defaultTransferAmount, safeMonthly, surplus } =
    ctx;
  const { promoM, secondPromo, feeRate } = ctx;
  const T = raw.transferAmount != null && Number.isFinite(raw.transferAmount)
    ? round2(
        Math.max(
          0,
          Math.min(raw.transferAmount, maxSafeTransfer, target.debt.balance)
        )
      )
    : defaultTransferAmount;

  const transferFee = round2(T * feeRate);
  const newBalanceOnPromo = round2(T + transferFee);
  const monthlyRequired = promoM > 0 ? round2(newBalanceOnPromo / promoM) : 0;

  const interestNoTransfer = approximateInterestIfNoTransfer(
    T,
    target.effApr,
    promoM
  );
  /** During 0% promo, interest on transferred balance is modelled as 0 */
  const interestWithTransfer = 0;

  const estimatedSavings = round2(
    Math.max(0, interestNoTransfer - transferFee)
  );

  const risk = riskFromRatio(monthlyRequired, surplus);
  const repaymentRatio =
    monthlyRequired > EPS ? safeMonthly / monthlyRequired : 1;

  const rolloverLikelihood = rolloverLikelihoodFromInputs({
    repaymentToRequiredRatio: repaymentRatio,
    surplus,
    requiredMonthly: monthlyRequired,
    band: raw.creditScoreBand,
  });

  const comparison: SmartRefinanceComparison = {
    currentInterest: interestNoTransfer,
    interestWithTransfer,
  };

  const recommendation: SmartRefinanceRecommendation = {
    transferAmount: T,
    monthlyPaymentRequired: monthlyRequired,
    promoPeriodMonths: promoM,
    estimatedSavings,
    transferFee,
    riskLevel: risk,
  };

  // --- Lifecycle scenarios (bounded, illustrative) ---
  const revertApr =
    raw.constants?.revertAprPercent ?? Math.max(target.revertApr, target.effApr);

  /** Baseline: rough interest avoided on slice T if you do not transfer (same window). */
  const baselineInterest = interestNoTransfer;

  /** Ideal: one transfer, cleared inside promo */
  const idealFees = transferFee;
  const idealSavings = round2(Math.max(0, baselineInterest - idealFees));

  /** Partial: pay 85% of required — remainder may need another transfer */
  const payPartial = monthlyRequired * 0.85;
  let bal = newBalanceOnPromo;
  for (let m = 0; m < promoM; m++) {
    bal = round2(bal - payPartial);
    if (bal <= EPS) {
      bal = 0;
      break;
    }
  }
  const remainingAfterPromo = Math.max(0, bal);
  let secondFee = 0;
  let bridgeInterest = 0;
  if (remainingAfterPromo > EPS) {
    bridgeInterest = round2(
      approximateInterestIfNoTransfer(remainingAfterPromo, revertApr, 4)
    );
    secondFee = round2(remainingAfterPromo * feeRate);
  }
  const onceTotalCost = round2(transferFee + secondFee + bridgeInterest);
  const onceSavings = round2(Math.max(0, baselineInterest - onceTotalCost));

  /** Worst: weak payments + multiple transfer fees (illustrative) */
  const payBad = monthlyRequired * 0.6;
  let multiFees = transferFee;
  let multiInterest = 0;
  let b = newBalanceOnPromo;
  const cycles = 3;
  for (let c = 0; c < cycles; c++) {
    const monthsThis = c === 0 ? promoM : secondPromo;
    for (let m = 0; m < monthsThis; m++) {
      b = round2(b - payBad);
      if (b <= EPS) {
        b = 0;
        break;
      }
    }
    if (b <= EPS) break;
    multiInterest += approximateInterestIfNoTransfer(b, revertApr, 2);
    const nf = round2(b * feeRate);
    multiFees = round2(multiFees + nf);
    b = round2(b + nf);
  }
  const multiTotalCost = round2(multiFees + multiInterest);
  const worstSavings = round2(Math.max(0, baselineInterest - multiTotalCost));

  const scenarios: LifecycleScenarioRow[] = [
    {
      name: 'ideal',
      transfers: 1,
      totalCost: idealFees,
      savings: idealSavings,
      totalFeesPaid: idealFees,
      remainingBalanceAfterPromo: 0,
    },
    {
      name: 'rollover_once',
      transfers: remainingAfterPromo > EPS ? 2 : 1,
      totalCost: onceTotalCost,
      savings: onceSavings,
      remainingBalanceAfterPromo: round2(remainingAfterPromo),
      totalFeesPaid: round2(transferFee + secondFee),
      totalInterestIfFailed: bridgeInterest,
    },
    {
      name: 'rollover_multiple',
      transfers: 3,
      totalCost: multiTotalCost,
      savings: worstSavings,
      risk: 'high',
      totalFeesPaid: multiFees,
      totalInterestIfFailed: multiInterest,
    },
  ];

  const messages: string[] = [
    `You could save about £${Math.round(idealSavings)} in this model if the balance is cleared within ${promoM} months.`,
    `To stay on track, plan for about £${monthlyRequired.toFixed(0)}/month toward this transfer (after the fee).`,
    'If the balance is not cleared before the promo ends, interest can jump — future 0% offers are not guaranteed.',
    'This strategy may require more than one balance transfer; fees add up each time.',
  ];

  if (risk === 'high') {
    messages.push(
      'Required payment is a large share of your surplus — treat this as high risk.'
    );
  }

  return {
    eligible: true,
    recommendation,
    comparison,
    messages,
    scenarios,
    rolloverLikelihood,
    surplus,
    safeMonthlyRepayment: round2(safeMonthly),
    maxSafeTransferAmount: maxSafeTransfer,
    defaultTransferAmount,
    sliderMin: 0,
    sliderMax: maxSafeTransfer,
    targetDebtId: target.debt.id,
    targetAprPercent: round2(target.effApr),
  };
}

/**
 * Recompute recommendation for an interactive slider without re-scanning debts.
 */
export function recalculateSmartRefinanceTransfer(
  base: SmartRefinanceInputs,
  transferAmount: number
): SmartRefinanceResult {
  return analyzeSmartRefinance({
    ...base,
    transferAmount,
  });
}
