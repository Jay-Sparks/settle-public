import type { BankTransaction } from '../../domain/banking';
import type { LinkedDebt } from '../../domain/debt';
import { getTransactionPayee, matchPayeeToLender } from './lenders';

export interface TransactionAnalysisOptions {
  /** Minimum number of outbound payments to same payee to count as "frequent" (default 2) */
  minRecurringCount?: number;
  /** Only consider transactions within this many days (default 180 ≈ 6 months) */
  withinDays?: number;
}

const DEFAULT_OPTIONS: Required<TransactionAnalysisOptions> = {
  minRecurringCount: 2,
  withinDays: 180,
};

/**
 * Outbound = money leaving the account (convention: negative amount).
 */
function isOutbound(tx: BankTransaction): boolean {
  return tx.amount < 0;
}

function parseTimestamp(ts: string): number {
  const ms = Date.parse(ts);
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Groups outbound transactions by payee (merchant/description), then by matched lender.
 * Detects frequent payees and links them to the lenders list.
 */
export function candidatesFromTransactions(args: {
  userId: string;
  bankConnectionId: string;
  transactions: BankTransaction[];
  options?: TransactionAnalysisOptions;
}): LinkedDebt[] {
  const { userId, bankConnectionId, transactions } = args;
  const opts = { ...DEFAULT_OPTIONS, ...args.options };

  const cutoffMs = Date.now() - opts.withinDays * 24 * 60 * 60 * 1000;
  const outbound = transactions.filter(
    (t) => isOutbound(t) && parseTimestamp(t.timestamp) >= cutoffMs
  );

  // Group by payee string
  const byPayee = new Map<string, BankTransaction[]>();
  for (const tx of outbound) {
    const payee = getTransactionPayee(tx);
    const key = payee.toLowerCase().replace(/\s+/g, ' ').trim() || 'unknown';
    if (!byPayee.has(key)) byPayee.set(key, []);
    byPayee.get(key)!.push(tx);
  }

  // Build lender -> { count, totalAmount, payeeKey } for recurring payees
  const byLender = new Map<
    string,
    { lenderId: string; lenderName: string; count: number; totalAmount: number; payeeKey: string }
  >();
  for (const [payeeKey, txs] of byPayee) {
    if (txs.length < opts.minRecurringCount) continue;
    const first = txs[0];
    const lender = matchPayeeToLender(getTransactionPayee(first));
    if (!lender) continue;
    const totalAmount = txs.reduce((sum, t) => sum + Math.abs(t.amount), 0);
    const existing = byLender.get(lender.id);
    if (!existing || existing.count < txs.length) {
      byLender.set(lender.id, {
        lenderId: lender.id,
        lenderName: lender.name,
        count: txs.length,
        totalAmount,
        payeeKey,
      });
    }
  }

  // One candidate per matched lender; infer minimum payment as average outflow
  const candidates: LinkedDebt[] = [];
  for (const entry of byLender.values()) {
    const inferredMinPayment =
      entry.count > 0 ? Math.round((entry.totalAmount / entry.count) * 100) / 100 : 0;
    candidates.push({
      id: `tx-${entry.lenderId}-${entry.payeeKey.slice(0, 20).replace(/\W/g, '_')}`,
      userId,
      bankAccountId: undefined,
      bankConnectionId,
      name: entry.lenderName,
      balance: 0, // unknown from transactions alone
      apr: 0,
      minimumPayment: inferredMinPayment,
      type: 'loan', // could be refined if we had category
      remainingTermMonths: undefined,
      providerName: entry.lenderName,
      productName: `Recurring payment (${entry.count} in last ${opts.withinDays} days)`,
    });
  }

  return candidates;
}
