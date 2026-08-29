import type { CandidateDebt, RoundupTargetDebt } from '@debtwise/core';
import { effectiveAprForDebt } from '@debtwise/core';

/**
 * Same rule as the API: positive balance, highest effective APR (avalanche).
 * Used when the summary payload has no target so the UI matches in-app portfolio state.
 */
export function pickRoundupTargetFromDebts(
  debts: CandidateDebt[]
): RoundupTargetDebt | null {
  const asOf = new Date();
  const withBalance = debts.filter((d) => {
    const b = Number(d.balance);
    return Number.isFinite(b) && b > 0;
  });
  if (withBalance.length === 0) return null;
  let best: CandidateDebt | null = null;
  let bestApr = -1;
  for (const d of withBalance) {
    const apr = effectiveAprForDebt(d, asOf);
    if (apr > bestApr) {
      bestApr = apr;
      best = d;
    }
  }
  if (!best) return null;
  const providerRaw =
    (best.providerName && String(best.providerName).trim()) ||
    (best.productName && String(best.productName).trim()) ||
    '';
  return {
    id: best.id,
    name: best.name,
    providerLabel: providerRaw || null,
    aprPercent: Math.round(bestApr * 100) / 100,
  };
}
