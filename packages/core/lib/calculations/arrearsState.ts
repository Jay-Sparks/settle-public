import type { CandidateDebt } from '../mobileApi/client';

/**
 * Self-declared arrears is the most important vulnerability signal in the app.
 * It flips the UX from "optimise" to "stabilise + signpost free advice",
 * suppressing all refinance/consolidation prompts and any upbeat framing.
 *
 * Rules:
 *  - We trust only what the user has told us — never infer arrears from bank
 *    data, because a missed transaction is not the same as a missed payment.
 *  - Any single debt being in arrears is enough to put the whole app into
 *    arrears-aware mode. Being in arrears on one debt while on track on
 *    another does not earn "optimisation" UX.
 */
export function hasAnyArrears(debts: CandidateDebt[]): boolean {
  if (!debts || debts.length === 0) return false;
  return debts.some((d) => d.isInArrears === true);
}

/** Debt IDs flagged as in arrears. */
export function debtIdsInArrears(debts: CandidateDebt[]): string[] {
  return debts.filter((d) => d.isInArrears === true).map((d) => d.id);
}
