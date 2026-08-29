import type { BankTransaction } from '../../domain/banking';
import { getTransactionPayee, matchPayeeToLender } from './lenders';

export type SuggestedBankPayment = {
  debtId: string;
  debtName: string;
  amount: number;
  paidAt: string;
  description: string;
};

type PortfolioDebtRef = {
  id: string;
  name: string;
  providerName?: string | null;
};

function parseTimestamp(ts: string): number {
  const ms = Date.parse(ts);
  return Number.isNaN(ms) ? 0 : ms;
}

function normaliseName(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\b(card|loan|account|plc)\b/gi, '')
    .trim();
}

function transactionMatchesDebt(payee: string, debt: PortfolioDebtRef): boolean {
  const p = payee.toLowerCase();
  const name = debt.name.trim().toLowerCase();
  if (name.length >= 4 && p.includes(name)) return true;
  const prov = debt.providerName?.trim().toLowerCase() ?? '';
  if (prov.length >= 4 && p.includes(prov)) return true;
  const lender = matchPayeeToLender(payee);
  if (!lender) return false;
  const ln = lender.name.toLowerCase();
  if (p.includes(ln)) return true;
  const debtNorm = normaliseName(debt.name);
  const lenderNorm = normaliseName(lender.name);
  if (debtNorm.includes(lenderNorm) || lenderNorm.includes(debtNorm.slice(0, 6))) {
    return true;
  }
  return false;
}

/**
 * Outbound transactions that likely represent payments toward existing portfolio debts.
 * Used after each (monthly) open-banking refresh; same cached data drives both this and candidates.
 */
export function suggestPaymentsFromTransactions(args: {
  transactions: BankTransaction[];
  portfolioDebts: PortfolioDebtRef[];
  withinDays?: number;
}): SuggestedBankPayment[] {
  const { transactions, portfolioDebts } = args;
  const withinDays = args.withinDays ?? 120;
  if (portfolioDebts.length === 0) return [];

  const cutoffMs = Date.now() - withinDays * 24 * 60 * 60 * 1000;
  const suggestions: SuggestedBankPayment[] = [];
  const seen = new Set<string>();

  for (const tx of transactions) {
    if (tx.amount >= 0) continue;
    if (parseTimestamp(tx.timestamp) < cutoffMs) continue;
    const payee = getTransactionPayee(tx);
    const debt = portfolioDebts.find((d) => transactionMatchesDebt(payee, d));
    if (!debt) continue;
    const amt = Math.round(Math.abs(tx.amount) * 100) / 100;
    const key = `${debt.id}|${tx.timestamp.slice(0, 16)}|${amt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    suggestions.push({
      debtId: debt.id,
      debtName: debt.name,
      amount: amt,
      paidAt: tx.timestamp,
      description: payee.length > 160 ? `${payee.slice(0, 157)}…` : payee,
    });
  }

  suggestions.sort((a, b) => b.paidAt.localeCompare(a.paidAt));
  return suggestions.slice(0, 50);
}
