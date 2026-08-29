import type { BankTransaction } from '../../domain/banking';

/**
 * Spare change if an outbound transaction were rounded up to the next whole pound.
 * Outflows use negative `amount` (open banking convention); inflows return 0.
 */
export function spareChangeRoundupForTransaction(tx: BankTransaction): number {
  if (tx.amount >= 0) return 0;
  const abs = Math.abs(tx.amount);
  const rounded = Math.ceil(abs);
  return Math.round(Math.max(0, rounded - abs) * 100) / 100;
}

/** `YYYY-MM` from an ISO 8601 timestamp (UTC month boundaries). */
export function calendarMonthKeyFromIsoTimestamp(ts: string): string {
  return ts.slice(0, 7);
}

export function currentUtcMonthKey(asOf: Date = new Date()): string {
  return asOf.toISOString().slice(0, 7);
}

export function sumOutboundRoundupsForMonth(
  transactions: BankTransaction[],
  monthKey: string
): number {
  let sum = 0;
  for (const t of transactions) {
    if (calendarMonthKeyFromIsoTimestamp(t.timestamp) !== monthKey) continue;
    sum += spareChangeRoundupForTransaction(t);
  }
  return Math.round(sum * 100) / 100;
}

export type RoundupTransactionLine = {
  id: string;
  merchantLabel: string;
  /** Positive pounds spent (absolute outflow). */
  amountOutflow: number;
  roundupAmount: number;
  timestamp: string;
};

function parseTs(ts: string): number {
  const n = Date.parse(ts);
  return Number.isNaN(n) ? 0 : n;
}

/** Most recent outbound spending rows with spare change, newest first. */
export function recentRoundupLinesFromTransactions(
  transactions: BankTransaction[],
  limit: number
): RoundupTransactionLine[] {
  const rows: RoundupTransactionLine[] = [];
  for (const t of transactions) {
    const ru = spareChangeRoundupForTransaction(t);
    if (ru <= 0) continue;
    const abs = Math.abs(t.amount);
    const label =
      (t.merchantName && String(t.merchantName).trim()) ||
      (t.description && String(t.description).trim().slice(0, 48)) ||
      'Purchase';
    rows.push({
      id: t.id,
      merchantLabel: label,
      amountOutflow: Math.round(abs * 100) / 100,
      roundupAmount: ru,
      timestamp: t.timestamp,
    });
  }
  rows.sort((a, b) => parseTs(b.timestamp) - parseTs(a.timestamp));
  return rows.slice(0, Math.max(0, limit));
}
