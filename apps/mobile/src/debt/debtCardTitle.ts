import type { CandidateDebt } from '@debtwise/core';

export function debtTypeLabel(type: CandidateDebt['type']): string {
  if (type === 'credit_card') return 'Credit card';
  if (type === 'bnpl') return 'Buy now, pay later';
  return 'Loan';
}

/**
 * Primary line for debt cards: product category + lender (not internal labels like "Loan 1").
 */
export function debtCardTitle(d: CandidateDebt): string {
  const kind = debtTypeLabel(d.type);
  const provider = d.providerName?.trim();
  if (provider) return `${kind} · ${provider}`;
  return d.name?.trim() || kind;
}
