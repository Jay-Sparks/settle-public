import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  MobileApiClient,
  RefinanceCheckpointDto,
} from '@debtwise/core';

/**
 * "Closed loop" for the Smart Refinance flow.
 *
 * When a user says they've applied for a 0% card, we store a lightweight
 * checkpoint so the dashboard can remind them of the promo end date and
 * their monthly target.
 *
 * Previously local-only — which was a real Consumer Duty risk on a
 * multi-year product because reinstalling the app or switching device
 * silently lost context. The store now mirrors to the server whenever we
 * have a logged-in user and the API is reachable, but still falls back to
 * the local copy so the dashboard keeps working offline.
 */

const STORAGE_PREFIX = '@settle/refinanceCheckpoint.v1:';

/** Which of the post-application checklist items the user has ticked off. */
export type RefinanceChecklistState = {
  confirmedFees?: boolean;
  confirmedCreditLimit?: boolean;
  confirmedAffordability?: boolean;
  transferredBalance?: boolean;
  setStandingOrder?: boolean;
};

/**
 * User-reported outcome after the promo period ends (Fix 9 retrospective).
 *
 * The original taxonomy overloaded `'skipped'` to mean *both* "I chose not
 * to apply" and "I haven't decided yet", which made downstream suppression
 * ambiguous. The taxonomy now breaks those out explicitly:
 *   • 'declined'       — applied and was turned down by the lender.
 *   • 'did_not_apply'  — chose not to apply after all.
 *   • 'skipped'        — kept only for back-compat with existing rows; new
 *                        UI paths should never write this.
 */
export type RefinanceOutcomeRating =
  | 'better'
  | 'as_expected'
  | 'worse'
  | 'declined'
  | 'did_not_apply'
  | 'skipped';

export type RefinanceOutcome = {
  rating: RefinanceOutcomeRating;
  capturedAt: number;
};

export type RefinanceCheckpoint = {
  /** Debt being refinanced (matches CandidateDebt.id). */
  debtId: string;
  /** Amount the user plans to transfer (£). */
  transferAmount: number;
  /** Monthly target required to clear within the promo (£). */
  monthlyTarget: number;
  /** ISO yyyy-mm-dd promo end date the user expects. */
  promoEndDate: string;
  createdAt: number;
  /** Optional — persisted checklist state so the dashboard card can resume. */
  checklist?: RefinanceChecklistState;
  /** Optional user-facing label for the debt, cached for dashboard rendering. */
  debtLabel?: string;
  /** Optional — modelled interest saved at the time the checkpoint was saved. */
  expectedInterestSaved?: number;
  /** Optional — captured once the user answers the retrospective prompt. */
  outcome?: RefinanceOutcome;
};

function keyFor(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

function validateLocal(parsed: RefinanceCheckpoint | null): RefinanceCheckpoint | null {
  if (!parsed || typeof parsed !== 'object') return null;
  if (
    typeof parsed.debtId !== 'string' ||
    !Number.isFinite(parsed.transferAmount) ||
    !Number.isFinite(parsed.monthlyTarget) ||
    typeof parsed.promoEndDate !== 'string'
  ) {
    return null;
  }
  return parsed;
}

async function readLocal(userId: string): Promise<RefinanceCheckpoint | null> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    if (!raw) return null;
    return validateLocal(JSON.parse(raw) as RefinanceCheckpoint);
  } catch {
    return null;
  }
}

async function writeLocal(
  userId: string,
  checkpoint: RefinanceCheckpoint
): Promise<void> {
  try {
    await AsyncStorage.setItem(keyFor(userId), JSON.stringify(checkpoint));
  } catch {
    /* non-fatal */
  }
}

function dtoToCheckpoint(dto: RefinanceCheckpointDto): RefinanceCheckpoint {
  return {
    debtId: dto.debtId,
    transferAmount: dto.transferAmount,
    monthlyTarget: dto.monthlyTarget,
    promoEndDate: dto.promoEndDate,
    createdAt: dto.createdAt,
    checklist: dto.checklist,
    debtLabel: dto.debtLabel,
    expectedInterestSaved: dto.expectedInterestSaved,
    outcome: dto.outcome,
  };
}

function checkpointToDto(c: RefinanceCheckpoint): RefinanceCheckpointDto {
  return {
    debtId: c.debtId,
    transferAmount: c.transferAmount,
    monthlyTarget: c.monthlyTarget,
    promoEndDate: c.promoEndDate,
    createdAt: c.createdAt,
    checklist: c.checklist,
    debtLabel: c.debtLabel,
    expectedInterestSaved: c.expectedInterestSaved,
    outcome: c.outcome,
  };
}

export async function loadRefinanceCheckpoint(
  userId: string,
  apiClient?: MobileApiClient | null
): Promise<RefinanceCheckpoint | null> {
  const local = await readLocal(userId);
  if (!apiClient) return local;

  try {
    const remote = await apiClient.getRefinanceCheckpoint(userId);
    if (!remote.checkpoint) {
      // Server authoritatively says nothing here — but if we have a local
      // record (e.g. device that hasn't synced yet) keep it and push.
      if (local) {
        try {
          await apiClient.putRefinanceCheckpoint(userId, {
            checkpoint: checkpointToDto(local),
          });
        } catch {
          /* non-fatal */
        }
        return local;
      }
      return null;
    }
    const fromServer = dtoToCheckpoint(remote.checkpoint);
    // Last-write-wins on createdAt: the side with the newer createdAt is the
    // authoritative view. Using createdAt (not a separate updatedAt) keeps the
    // schema small while still reflecting the latest meaningful mutation.
    const winner =
      local && local.createdAt > fromServer.createdAt ? local : fromServer;
    // Persist the winner to both stores so they reconverge.
    await writeLocal(userId, winner);
    if (winner !== fromServer) {
      try {
        await apiClient.putRefinanceCheckpoint(userId, {
          checkpoint: checkpointToDto(winner),
        });
      } catch {
        /* non-fatal */
      }
    }
    return winner;
  } catch {
    return local;
  }
}

export async function saveRefinanceCheckpoint(
  userId: string,
  checkpoint: Omit<RefinanceCheckpoint, 'createdAt'>,
  apiClient?: MobileApiClient | null
): Promise<void> {
  const full: RefinanceCheckpoint = { ...checkpoint, createdAt: Date.now() };
  await writeLocal(userId, full);
  if (!apiClient) return;
  try {
    await apiClient.putRefinanceCheckpoint(userId, {
      checkpoint: checkpointToDto(full),
    });
  } catch {
    /* non-fatal — local copy still intact */
  }
}

/** Merge partial updates (e.g. checklist ticks, outcome) onto an existing checkpoint. */
export async function updateRefinanceCheckpoint(
  userId: string,
  patch: Partial<RefinanceCheckpoint>,
  apiClient?: MobileApiClient | null
): Promise<RefinanceCheckpoint | null> {
  const existing = await readLocal(userId);
  if (!existing) return null;
  // Bump createdAt on meaningful patches so last-write-wins on the server.
  const merged: RefinanceCheckpoint = {
    ...existing,
    ...patch,
    checklist: patch.checklist
      ? { ...existing.checklist, ...patch.checklist }
      : existing.checklist,
    createdAt: Date.now(),
  };
  await writeLocal(userId, merged);
  if (apiClient) {
    try {
      await apiClient.putRefinanceCheckpoint(userId, {
        checkpoint: checkpointToDto(merged),
      });
    } catch {
      /* non-fatal */
    }
  }
  return merged;
}

export async function clearRefinanceCheckpoint(
  userId: string,
  apiClient?: MobileApiClient | null
): Promise<void> {
  try {
    await AsyncStorage.removeItem(keyFor(userId));
  } catch {
    /* non-fatal */
  }
  if (!apiClient) return;
  try {
    await apiClient.deleteRefinanceCheckpoint(userId);
  } catch {
    /* non-fatal */
  }
}

/** Days until promo end; negative if already past. Null on bad input. */
export function daysUntilPromoEnd(checkpoint: RefinanceCheckpoint): number | null {
  const end = Date.parse(checkpoint.promoEndDate);
  if (!Number.isFinite(end)) return null;
  const diffMs = end - Date.now();
  return Math.round(diffMs / (24 * 60 * 60 * 1000));
}

export function daysSinceCreated(checkpoint: RefinanceCheckpoint): number {
  const diffMs = Date.now() - checkpoint.createdAt;
  return Math.max(0, Math.round(diffMs / (24 * 60 * 60 * 1000)));
}

/**
 * Derive which dashboard shape should be shown for a given checkpoint:
 *   - 'active'        → user is inside the promo window; show checklist reminder.
 *   - 'winding_down'  → promo end within 30 days; nudge to clear / refinance.
 *   - 'retrospective' → promo ended (and outcome not yet captured); ask how it went.
 *   - 'dormant'       → outcome already captured OR checkpoint aged out.
 */
export type RefinanceCheckpointPhase =
  | 'active'
  | 'winding_down'
  | 'retrospective'
  | 'dormant';

/** How long `'skipped'` / `'did_not_apply'` outcomes keep lingering in
 * `retrospective` before we drop the card off the dashboard. Previously
 * `'skipped'` behaved exactly like "no outcome captured yet" — the card
 * kept asking until the 540-day absolute-age guard hit, which trained
 * users to ignore it. */
export const REFINANCE_SKIPPED_RETENTION_DAYS = 60;

/** How long a `'worse'` outcome suppresses further Smart Refinance
 * re-promotes. Keeps us from repeatedly pushing a product the user already
 * told us didn't work for them. */
export const REFINANCE_WORSE_SUPPRESSION_DAYS = 365;

/** How long a `'declined'` outcome suppresses re-promotes. Shorter than
 * the `'worse'` window because a lender decline often reflects a point-in-
 * time credit situation that may change; re-offering after ~3 months is
 * reasonable, but in the meantime we should not repeatedly push the same
 * product at a user who has just been turned down. */
export const REFINANCE_DECLINED_SUPPRESSION_DAYS = 90;

/**
 * Outcome ratings that mean "the retrospective is captured but the user
 * did not go through with a refinance". Used by phase logic to age the
 * card off on the shorter retention window (so we don't nag) while still
 * letting downstream code read the outcome for calibration.
 */
const NON_TRANSACTED_RATINGS: Array<RefinanceOutcome['rating']> = [
  'skipped',
  'did_not_apply',
  'declined',
];

export function phaseForCheckpoint(
  checkpoint: RefinanceCheckpoint
): RefinanceCheckpointPhase {
  const age = daysSinceCreated(checkpoint);
  if (checkpoint.outcome) {
    if (NON_TRANSACTED_RATINGS.includes(checkpoint.outcome.rating)) {
      // Age out the non-transacted retrospective so it doesn't nag
      // indefinitely. Beyond the retention window the loop is closed: the
      // outcome is recorded, the card goes away, and downstream surfaces
      // can still read it for suppression/calibration.
      const daysSinceCaptured =
        (Date.now() - checkpoint.outcome.capturedAt) /
        (24 * 60 * 60 * 1000);
      if (daysSinceCaptured >= REFINANCE_SKIPPED_RETENTION_DAYS) {
        return 'dormant';
      }
    } else {
      return 'dormant';
    }
  }
  const days = daysUntilPromoEnd(checkpoint);
  if (age > 540) return 'dormant';
  if (days == null) {
    return age > 30 ? 'retrospective' : 'active';
  }
  if (days < 0) return 'retrospective';
  if (days <= 30) return 'winding_down';
  return 'active';
}

/**
 * Returns true when a past checkpoint captured an outcome that should
 * suppress further Smart Refinance promotion.
 *
 * Two cases:
 *   • `'worse'`    — user reported the refinance was worse than modelled.
 *                    Suppressed for the full `WORSE` window.
 *   • `'declined'` — user was declined by the lender. Suppressed for the
 *                    shorter `DECLINED` window — credit situations change,
 *                    so indefinite suppression would be paternalistic.
 *
 * Downstream surfaces (restructure banner, Smart Refinance re-promotes)
 * should read this and hide themselves when it returns true.
 */
export function shouldSuppressRefinancePromotion(
  checkpoint: RefinanceCheckpoint | null
): boolean {
  if (!checkpoint?.outcome) return false;
  const daysSinceCaptured =
    (Date.now() - checkpoint.outcome.capturedAt) / (24 * 60 * 60 * 1000);
  if (checkpoint.outcome.rating === 'worse') {
    return daysSinceCaptured < REFINANCE_WORSE_SUPPRESSION_DAYS;
  }
  if (checkpoint.outcome.rating === 'declined') {
    return daysSinceCaptured < REFINANCE_DECLINED_SUPPRESSION_DAYS;
  }
  return false;
}
