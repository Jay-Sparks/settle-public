import type { CandidateDebt } from './mobileApi/client';

/**
 * Subset of persisted pre-auth onboarding state used to recover typed debts
 * when React state is empty (e.g. cold start from verify-email deep link).
 */
export type OnboardingDebtCheckpointPayload = {
  firstSessionDebts?: CandidateDebt[] | null;
};

/**
 * Prefer in-memory debts from the current session; if empty, fall back to the
 * last saved onboarding checkpoint so verify → set-password → auth can still
 * POST /debts/portfolio on first session.
 */
export function mergeOnboardingDebtsForHandoff(
  memoryDebts: CandidateDebt[],
  checkpoint: OnboardingDebtCheckpointPayload | null | undefined
): CandidateDebt[] {
  if (memoryDebts.length > 0) return memoryDebts;
  const fromCheckpoint = checkpoint?.firstSessionDebts;
  if (Array.isArray(fromCheckpoint) && fromCheckpoint.length > 0) {
    return fromCheckpoint;
  }
  return [];
}
