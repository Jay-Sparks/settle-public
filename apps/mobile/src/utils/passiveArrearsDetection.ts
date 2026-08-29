import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  CandidateDebt,
  GetMonthlyProgressSummaryResponse,
} from '@debtwise/core';

/**
 * Passive arrears signals — heuristics only.
 *
 * We deliberately do NOT flip `isInArrears` automatically. These signals drive
 * a soft-modal that asks the user whether they've missed a payment. The bar
 * for opening that modal is high:
 *   - Any self-declared arrears already → skip (already handled).
 *   - No observed bank data → skip (no evidence).
 *   - **≥21 days of Open Banking data required** — below that, one-off
 *     missed weeks look identical to irregular income. The gate exists
 *     specifically to stop false-positives on fresh OB connections and
 *     gig-economy / self-employed users.
 *   - No minimum payment obligations → skip.
 *   - Current-window debt payments are materially less than expected minimums.
 *   - Prior-month debt-free date is regressing (debt-free date moving out).
 *
 * We also store per-user dismissal keyed by calendar month so we don't pester.
 */

/**
 * Minimum observed-bank-data window, in days, before passive arrears detection
 * may fire. A full pay cycle + a grace period to ensure even monthly payers
 * are represented in the sample.
 */
export const PASSIVE_ARREARS_MIN_WINDOW_DAYS = 21;

const DISMISSED_KEY_PREFIX = '@settle/passiveArrearsPromptDismissed.v1:';

export type PassiveArrearsSignal = {
  shouldPrompt: boolean;
  /** Short reason fragment for telemetry / debugging — NOT shown verbatim to the user. */
  reason?:
    | 'payments_below_minimums'
    | 'debt_free_date_regressing'
    | 'insufficient_window'
    | 'no_signal';
};

export function detectPassiveArrearsSignal(args: {
  debts: CandidateDebt[];
  summary: GetMonthlyProgressSummaryResponse | null;
}): PassiveArrearsSignal {
  const { debts, summary } = args;

  if (!summary || !summary.available || !summary.observedBankData) {
    return { shouldPrompt: false, reason: 'no_signal' };
  }

  // Minimum observation-window gate.
  //
  // Until we've seen ≥21 days of Open Banking data, absences are not
  // sufficient evidence of missed payments: irregular-income users (gig
  // workers, commission-led, self-employed) routinely cluster debt
  // payments at one end of the month. Firing the arrears modal on a
  // 7-day window for that cohort would be both wrong and distressing.
  const windowDays = summary.observedBankDataWindowDays ?? 0;
  if (windowDays < PASSIVE_ARREARS_MIN_WINDOW_DAYS) {
    return { shouldPrompt: false, reason: 'insufficient_window' };
  }

  const anySelfDeclared = debts.some((d) => d.isInArrears === true);
  if (anySelfDeclared) return { shouldPrompt: false, reason: 'no_signal' };

  const expectedMinimums = debts.reduce(
    (acc, d) => acc + (Number.isFinite(d.minimumPayment) ? d.minimumPayment : 0),
    0
  );
  if (expectedMinimums <= 0) return { shouldPrompt: false, reason: 'no_signal' };

  const observed = summary.debtPaymentsInWindow;
  // Heuristic: if we see less than half of expected minimums, this is a
  // strong enough signal to ask the user (not to mark them arrears).
  if (observed < expectedMinimums * 0.5) {
    return { shouldPrompt: true, reason: 'payments_below_minimums' };
  }

  // Secondary: negative progress (debt-free moving further away) paired with
  // no overpayment detected is also worth a gentle check.
  if (
    summary.monthsDeltaVsPriorMonth < -1 &&
    !summary.overpaymentDetected
  ) {
    return { shouldPrompt: true, reason: 'debt_free_date_regressing' };
  }

  return { shouldPrompt: false, reason: 'no_signal' };
}

function monthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export async function hasDismissedPassiveArrearsThisMonth(
  userId: string
): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(`${DISMISSED_KEY_PREFIX}${userId}`);
    if (!raw) return false;
    return raw === monthKey();
  } catch {
    return false;
  }
}

export async function rememberPassiveArrearsDismissal(
  userId: string
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      `${DISMISSED_KEY_PREFIX}${userId}`,
      monthKey()
    );
  } catch {
    /* non-fatal */
  }
}
