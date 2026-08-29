import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * First-session "wow" snapshot.
 *
 * When a user finishes the Portfolio Discovery / Plan screen during onboarding
 * we persist the headline numbers they just saw. On first dashboard landing
 * we surface those numbers in a small acknowledgement card ("your plan is
 * saved — estimated debt-free around <date>") so there is an explicit bridge
 * between the onboarding promise and the main app.
 *
 * In practice the dashboard's hero re-computes an equivalent payoff date from
 * the same deterministic engine, so the numbers match by construction. The
 * snapshot protects against two failure modes:
 *
 * 1. **Perception drift** — even if the number is the same, users don't
 *    always recognise it as "the one I saw". Restating it anchors the promise.
 * 2. **Edge-case drift** — if the engine later produces a different number
 *    (e.g. roundups already opted-in, extras re-applied), the card still
 *    shows the pinned estimate so the user isn't silently moved to a
 *    different timeline between screens.
 *
 * The snapshot is consumed on dismiss and auto-expires after 14 days so we
 * never surface a stale promise if the user returns much later.
 */
const STORAGE_KEY = 'first_session_wow_snapshot/v1';
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export interface FirstSessionWowSnapshot {
  /** Total balance (£) across all onboarding debts at the time of save. */
  totalBalance: number;
  /** Baseline months-to-payoff from the onboarding computation. */
  monthsToPayoff: number;
  /** ISO string — baseline payoff date rendered on the onboarding plan. */
  debtFreeDateIso: string;
  /** Baseline total-interest estimate (£). */
  totalInterest: number;
  /** Extra-monthly the user was considering when they hit "Save and continue". */
  extraMonthly: number;
  /** True if the baseline simulation hit the long-horizon cap. */
  baselineVeryLong: boolean;
  /** Number of debts captured at save time. */
  debtCount: number;
  /** Epoch ms when the snapshot was written. */
  savedAt: number;
}

function isSnapshot(v: unknown): v is FirstSessionWowSnapshot {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.totalBalance === 'number' &&
    typeof s.monthsToPayoff === 'number' &&
    typeof s.debtFreeDateIso === 'string' &&
    typeof s.totalInterest === 'number' &&
    typeof s.extraMonthly === 'number' &&
    typeof s.baselineVeryLong === 'boolean' &&
    typeof s.debtCount === 'number' &&
    typeof s.savedAt === 'number'
  );
}

export async function saveFirstSessionWowSnapshot(
  snapshot: Omit<FirstSessionWowSnapshot, 'savedAt'>
): Promise<void> {
  const withTime: FirstSessionWowSnapshot = { ...snapshot, savedAt: Date.now() };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(withTime));
  } catch {
    // Persistence is best-effort — the dashboard hero still shows the right
    // numbers without the snapshot; we just skip the acknowledgement card.
  }
}

export async function loadFirstSessionWowSnapshot(): Promise<FirstSessionWowSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isSnapshot(parsed)) {
      await AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined);
      return null;
    }
    if (Date.now() - parsed.savedAt > MAX_AGE_MS) {
      await AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function clearFirstSessionWowSnapshot(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // Best-effort; the snapshot auto-expires after MAX_AGE_MS.
  }
}
