import type { CreditCardBalanceKind, Debt } from '../../types/debt';
import {
  DEFAULT_BALANCE_TRANSFER_FEE_PERCENT,
  DEFAULT_BALANCE_TRANSFER_PROMO_MONTHS,
  DEFAULT_MINIMUM_PAYMENT_PERCENT,
} from './balanceTransfer';

const EPS = 1e-6;
const MAX_MONTHS = 600;

export type CcSimPhase = 'interest_free' | 'interest_applied' | 'post_transfer';

/** One row per simulated month (month 0 = starting balance). */
export type CreditCardPathMonthlySnapshot = {
  month: number;
  balance: number;
  phase: CcSimPhase;
  event?: string;
};

export type CreditCardPathSimulationResult = {
  baseline: CreditCardPathMonthlySnapshot[];
  action: CreditCardPathMonthlySnapshot[];
};

export type CreditCardPathSimInput = Pick<
  Debt,
  | 'balance'
  | 'minimumPayment'
  | 'apr'
  | 'standardApr'
  | 'interestFreeUntil'
  | 'promotionalApr'
  | 'balanceTransferFeePercent'
  | 'minimumPaymentPercent'
  | 'balanceTransferPromoMonths'
  | 'creditCardBalanceKind'
> & {
  balanceTransferDurationMonths?: number;
};

function interestForCreditCardMonth(
  balance: number,
  inPromo: boolean,
  revertAprAnnual: number,
  promotionalAprAnnual: number | undefined,
  kind: CreditCardBalanceKind | undefined
): number {
  const revertM = Math.max(0, revertAprAnnual) / 100 / 12;
  const promoM = Math.max(0, promotionalAprAnnual ?? 0) / 100 / 12;
  if (!inPromo) {
    return balance * revertM;
  }
  const k = kind ?? 'unknown';
  if (k === 'balance_transfer' || k === 'cash_transfer') {
    return balance * promoM;
  }
  if (k === 'spending') {
    return balance * revertM;
  }
  return balance * (promoM + revertM) / 2;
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

function transferDurationMonths(d: CreditCardPathSimInput): number {
  const v =
    d.balanceTransferDurationMonths ??
    d.balanceTransferPromoMonths ??
    DEFAULT_BALANCE_TRANSFER_PROMO_MONTHS;
  return Math.max(1, Math.min(120, Math.floor(v)));
}

function feePercent(d: CreditCardPathSimInput, override?: number): number {
  if (override != null && Number.isFinite(override)) {
    return Math.min(100, Math.max(0, override));
  }
  const f = d.balanceTransferFeePercent ?? DEFAULT_BALANCE_TRANSFER_FEE_PERCENT;
  return Math.min(100, Math.max(0, f));
}

function minPaymentPercent(d: CreditCardPathSimInput, override?: number): number {
  if (override != null && Number.isFinite(override)) {
    return Math.min(100, Math.max(0, override));
  }
  const p = d.minimumPaymentPercent ?? DEFAULT_MINIMUM_PAYMENT_PERCENT;
  return Math.min(100, Math.max(0, p));
}

function inPromoWindow(d: Date, until: Date | null): boolean {
  if (!until || Number.isNaN(until.getTime())) return false;
  return d.getTime() < until.getTime();
}

function phaseFor(
  inPromo: boolean,
  afterTransferSegment: boolean
): CcSimPhase {
  if (inPromo) {
    return afterTransferSegment ? 'post_transfer' : 'interest_free';
  }
  return 'interest_applied';
}

/**
 * Month-by-month revolving model: minimum payment each month; interest when not in a 0% window.
 * Action path applies one balance transfer (fee + new 0% + new min %) the first time the saved promo ends.
 */
function simulateOnePath(
  debt: CreditCardPathSimInput,
  anchor: Date,
  applyTransferAtPromoEnd: boolean,
  opts: {
    feePercent: number;
    durationMonths: number;
    minPayPercent: number;
  }
): CreditCardPathMonthlySnapshot[] {
  const revertApr = Math.max(0, debt.standardApr ?? debt.apr);
  const promoAprAnnual = debt.promotionalApr;
  const originalUntil = debt.interestFreeUntil?.trim()
    ? new Date(debt.interestFreeUntil)
    : null;
  if (originalUntil && Number.isNaN(originalUntil.getTime())) {
    return [{ month: 0, balance: Math.max(0, debt.balance), phase: 'interest_applied' }];
  }

  let balance = Math.max(0, debt.balance);
  let minPay = Math.max(0, debt.minimumPayment);
  let activeUntil: Date | null = originalUntil;
  let transferDone = false;

  const snaps: CreditCardPathMonthlySnapshot[] = [];

  const d0 = anchor;
  let prevInPromo = inPromoWindow(d0, activeUntil);

  snaps.push({
    month: 0,
    balance,
    phase: phaseFor(prevInPromo, false),
  });

  for (let step = 1; step <= MAX_MONTHS; step++) {
    if (balance <= EPS) {
      break;
    }

    const d = addCalendarMonths(anchor, step - 1);
    let inPromo = inPromoWindow(d, activeUntil);
    let event: string | undefined;
    let phase: CcSimPhase;

    if (
      applyTransferAtPromoEnd &&
      !transferDone &&
      debt.interestFreeUntil?.trim() &&
      originalUntil &&
      prevInPromo &&
      !inPromo
    ) {
      balance = balance * (1 + opts.feePercent / 100);
      activeUntil = addCalendarMonths(d, opts.durationMonths);
      minPay = balance * (opts.minPayPercent / 100);
      transferDone = true;
      inPromo = inPromoWindow(d, activeUntil);
      event = 'Balance transfer applied';
      phase = 'post_transfer';
    } else {
      if (prevInPromo && !inPromo) {
        event = '0% period ends';
      }
      phase = phaseFor(inPromo, transferDone);
    }

    const interest = interestForCreditCardMonth(
      balance,
      inPromo,
      revertApr,
      promoAprAnnual,
      debt.creditCardBalanceKind
    );
    const totalDue = balance + interest;
    const pay = Math.min(minPay, totalDue);
    balance = Math.max(0, totalDue - pay);

    snaps.push({
      month: step,
      balance,
      phase,
      event,
    });

    prevInPromo = inPromo;

    if (balance <= EPS) {
      break;
    }
  }

  return snaps;
}

function padToEqualLength(
  a: CreditCardPathMonthlySnapshot[],
  b: CreditCardPathMonthlySnapshot[]
): {
  baseline: CreditCardPathMonthlySnapshot[];
  action: CreditCardPathMonthlySnapshot[];
} {
  const cap = Math.max(a.length, b.length);
  const target = Math.max(cap, Math.ceil(cap * 1.1));

  const extend = (snaps: CreditCardPathMonthlySnapshot[]): CreditCardPathMonthlySnapshot[] => {
    if (snaps.length >= target) {
      return snaps.slice(0, target);
    }
    const out = snaps.slice();
    const last = out[out.length - 1]!;
    while (out.length < target) {
      const m = out.length;
      out.push({
        month: m,
        balance: last.balance,
        phase: last.phase,
      });
    }
    return out;
  };

  return { baseline: extend(a), action: extend(b) };
}

/**
 * Baseline = stay on the card; no transfer. Action = transfer when the saved 0% period ends (if still in debt).
 * Set `options.includeBalanceTransfer` false to duplicate baseline into `action` (single-line UI).
 */
export function simulateCreditCardPaths(
  debt: CreditCardPathSimInput,
  currentDate: Date = new Date(),
  options?: {
    includeBalanceTransfer?: boolean;
    feePercent?: number;
    durationMonths?: number;
    minimumPaymentPercent?: number;
  }
): CreditCardPathSimulationResult {
  const include = options?.includeBalanceTransfer !== false;
  const fee = feePercent(debt, options?.feePercent);
  const duration = options?.durationMonths ?? transferDurationMonths(debt);
  const minPct = minPaymentPercent(debt, options?.minimumPaymentPercent);

  const anchor = new Date(currentDate.getTime());

  const baseline = simulateOnePath(debt, anchor, false, {
    feePercent: fee,
    durationMonths: duration,
    minPayPercent: minPct,
  });

  const actionRaw = include
    ? simulateOnePath(debt, anchor, true, {
        feePercent: fee,
        durationMonths: duration,
        minPayPercent: minPct,
      })
    : baseline.map((s) => ({ ...s }));

  return padToEqualLength(baseline, actionRaw);
}

/**
 * Month index where the balance first hits zero after the last positive balance
 * (ignores leading zeros; avoids padded tail being mistaken for payoff).
 */
export function payoffMonthIndex(path: CreditCardPathMonthlySnapshot[]): number | null {
  let lastPositive = -1;
  for (let i = 0; i < path.length; i++) {
    if (path[i]!.balance > EPS) lastPositive = i;
  }
  if (lastPositive < 0) {
    return path[0] && path[0].balance <= EPS ? 0 : null;
  }
  const j = lastPositive + 1;
  if (j < path.length && path[j]!.balance <= EPS) return j;
  return null;
}

/** Positive = action reaches zero sooner. */
export function monthsSoonerWithAction(
  baseline: CreditCardPathMonthlySnapshot[],
  action: CreditCardPathMonthlySnapshot[]
): number | null {
  const b = payoffMonthIndex(baseline);
  const a = payoffMonthIndex(action);
  if (b == null || a == null) return null;
  const d = b - a;
  return d > 0 ? d : null;
}
