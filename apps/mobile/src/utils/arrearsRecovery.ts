import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Arrears recovery tracking.
 *
 * The app has a well-formed entry path into the supportive-arrears UX
 * (`ArrearsDetectionModal` + per-debt `isInArrears` flag), but it never had
 * an equally visible recovery path. Once a user confirmed they were behind,
 * the dashboard softened permanently with no prompt to come back out —
 * users would have to know to dive into `DebtDetailScreen` and flip the
 * switch manually.
 *
 * This module stores a per-user "first declared" timestamp (AsyncStorage only)
 * that we use for two things:
 *
 *   1. Fire an in-app `arrears_check_in` reminder 30+ days after declaration
 *      so the user is actively prompted to update their status.
 *   2. Surface a dashboard CTA ("Things have stabilised — update my status")
 *      so the recovery path is visible without hunting through debt detail
 *      screens.
 *
 * The stamp is cleared automatically when the user exits supportive mode.
 */

const KEY_PREFIX = '@settle/arrearsDeclaredAt.v1:';

function keyFor(userId: string): string {
  return `${KEY_PREFIX}${userId}`;
}

export async function loadArrearsDeclaredAt(
  userId: string
): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function recordArrearsDeclared(
  userId: string,
  at: number = Date.now()
): Promise<void> {
  try {
    const existing = await loadArrearsDeclaredAt(userId);
    // Preserve the earliest known declaration time so a user who ticks a
    // second debt into arrears two weeks later doesn't have the recovery
    // countdown reset. 30 days from *first* declaration is the right
    // anchor for "how are things now?".
    if (existing && existing > 0 && existing <= at) return;
    await AsyncStorage.setItem(keyFor(userId), String(at));
  } catch {
    /* non-fatal */
  }
}

export async function clearArrearsDeclaredAt(userId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(keyFor(userId));
  } catch {
    /* non-fatal */
  }
}
