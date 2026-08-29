import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Tracks when the user first became "engaged" — i.e. had a portfolio they
 * could actually be progressed on. This is the anchor for the day 7 / 14 /
 * 21 outbound-voice reminders shipped in this sprint.
 *
 * We explicitly do *not* use `authUser.createdAt` as the anchor because a
 * new sign-up who bounces before adding any debts has no progress to check
 * in on — nudging them at day 7 would be spam with nothing to reinforce.
 *
 * Behaviour:
 *   • Recorded once, the first time `recordFirstEngagementIfAbsent` is
 *     called with `hasPortfolio=true` (typically on the first dashboard
 *     render with a saved debt).
 *   • Never overwritten — so app reinstalls/ re-auths on a device that
 *     already has the stamp keep the same anchor and the reminder cadence
 *     is not reset.
 *   • Cleared on explicit sign-out is the caller's responsibility (we
 *     don't wipe it here, because re-login on the same device should keep
 *     the anchor, and per-user scoping is already handled by the server
 *     keying other state by user id).
 */

const KEY = '@settle/firstEngagementAt.v1';

export async function loadFirstEngagementAt(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export async function recordFirstEngagementIfAbsent(
  hasPortfolio: boolean
): Promise<number | null> {
  if (!hasPortfolio) return loadFirstEngagementAt();
  try {
    const existing = await AsyncStorage.getItem(KEY);
    if (existing) {
      const n = Number(existing);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
    const now = Date.now();
    await AsyncStorage.setItem(KEY, String(now));
    return now;
  } catch {
    return null;
  }
}

/** Test / admin-reset hook. Not used in the product flow. */
export async function clearFirstEngagement(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    /* non-fatal */
  }
}
