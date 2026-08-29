import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NextStepKind } from '../components/NextStepCard';

/**
 * Per-kind snooze for the dashboard "Your next step" card.
 *
 * Addresses the retention risk that persistent conditions (e.g. always-on
 * "enable roundups", "add surplus") produce the same card every session and
 * read as nag. Users can now snooze a *kind* for 30 days; the derivation
 * function skips snoozed kinds and falls through to the next appropriate
 * step.
 *
 * Snoozing is never offered for safety-critical kinds ('arrears',
 * 'unsustainable_minimum') — those must not be user-dismissible. The UI
 * enforces this too.
 */

const STORAGE_KEY = '@settle/nextStepSnooze.v1';

const DAY_MS = 24 * 60 * 60 * 1000;

export type SnoozeMap = Partial<Record<NextStepKind, number>>;

/** Kinds that are always surfaced regardless of snooze state. */
export const NON_SNOOZABLE_NEXT_STEPS: ReadonlySet<NextStepKind> = new Set([
  'arrears',
  'unsustainable_minimum',
]);

export function isSnoozable(kind: NextStepKind): boolean {
  return !NON_SNOOZABLE_NEXT_STEPS.has(kind);
}

export async function loadNextStepSnoozes(): Promise<SnoozeMap> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SnoozeMap;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

export async function snoozeNextStepKind(
  kind: NextStepKind,
  days = 30
): Promise<SnoozeMap> {
  if (!isSnoozable(kind)) {
    // Safety-critical kinds are never snoozable. Return current state.
    return loadNextStepSnoozes();
  }
  const current = await loadNextStepSnoozes();
  const next: SnoozeMap = { ...current, [kind]: Date.now() + days * DAY_MS };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* non-fatal */
  }
  return next;
}

export function isKindSnoozedNow(
  map: SnoozeMap,
  kind: NextStepKind,
  now = Date.now()
): boolean {
  if (!isSnoozable(kind)) return false;
  const until = map[kind];
  return typeof until === 'number' && until > now;
}

export function activeSnoozedKinds(
  map: SnoozeMap,
  now = Date.now()
): Set<NextStepKind> {
  const out = new Set<NextStepKind>();
  for (const [k, until] of Object.entries(map) as [NextStepKind, number][]) {
    if (isSnoozable(k) && typeof until === 'number' && until > now) {
      out.add(k);
    }
  }
  return out;
}
