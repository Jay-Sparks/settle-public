import type { BankTransaction } from '../../domain/banking';
import { spareChangeRoundupForTransaction } from './transactionRoundups';

/** Fallback when no open-banking spending in the rolling window. */
export const DEFAULT_ROUNDUP_ESTIMATE = 15;

/** Rolling window aligned with “typical month” of card spend for the estimate. */
export const ROUNDUP_ESTIMATE_WINDOW_DAYS = 30;

const WINDOW_MS = ROUNDUP_ESTIMATE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

function parseTimestamp(ts: string): number {
  const ms = Date.parse(ts);
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Sum of “spare change” if each outbound amount were rounded up to the next whole pound,
 * over the last {@link ROUNDUP_ESTIMATE_WINDOW_DAYS} days before `asOf`.
 *
 * Uses **negative `amount` only** (outflows / spending from open banking). Inflows are ignored.
 */
export function estimateRoundupsFromOpenBankingSpending(
  transactions: BankTransaction[],
  asOf: Date,
  fallback = DEFAULT_ROUNDUP_ESTIMATE
): number {
  const cutoffMs = asOf.getTime() - WINDOW_MS;
  const outbound = transactions.filter(
    (t) => t.amount < 0 && parseTimestamp(t.timestamp) >= cutoffMs
  );

  if (outbound.length === 0) return fallback;

  let sum = 0;
  for (const tx of outbound) {
    sum += spareChangeRoundupForTransaction(tx);
  }

  return Math.round(sum * 100) / 100;
}

/**
 * Same as {@link estimateRoundupsFromOpenBankingSpending} with `asOf = new Date()` (live clock).
 * Monthly figure is the sum of per-transaction roundups across the rolling window.
 */
export function estimateRoundupsFromTransactions(
  transactions: BankTransaction[],
  fallback = DEFAULT_ROUNDUP_ESTIMATE
): number {
  return estimateRoundupsFromOpenBankingSpending(transactions, new Date(), fallback);
}
