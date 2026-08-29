import AsyncStorage from '@react-native-async-storage/async-storage';
import { ROUNDUP_APPLY_INTENT_EXPIRY_DAYS } from '@debtwise/core';

/**
 * Lightweight "reminder" layer.
 *
 * We do not yet depend on expo-notifications because (a) it requires native
 * builds and (b) on Android 13+ it needs POST_NOTIFICATIONS permission UX we
 * don't want to ship half-complete.
 *
 * Instead, this module is the single source of truth for "what should we be
 * nudging this user about?" It stores user preferences + scheduled reminders
 * in AsyncStorage and computes the currently-due reminders on demand.
 *
 * The dashboard reads `computeDueReminders` on foreground and surfaces the
 * output as in-app cards. When we later add true push/local notifications,
 * the scheduler will read the same persisted state — so opt-in preferences
 * and snooze state transfer without migration.
 *
 * Reminder kinds:
 *   - weekly_check_in  → 7-day cadence nudge to open the app + review progress
 *   - roundup_expiry   → pending round-up apply intent is approaching expiry
 *   - promo_end        → Smart Refinance promo period ending soon
 *   - spare_cash_review→ "still a fit?" check-in for long-running commitments
 */

const PREFS_KEY = '@settle/reminderPrefs.v1';
const STATE_KEY = '@settle/reminderState.v1';

const DAY_MS = 24 * 60 * 60 * 1000;

export type ReminderKind =
  | 'weekly_check_in'
  | 'roundup_expiry'
  | 'promo_end'
  | 'spare_cash_review'
  | 'arrears_check_in'
  // First-21-days outbound-voice reminders. These are the minimum-viable
  // "we notice you exist" touchpoints for a user who has added debts but
  // may not return for a few weeks. They are anchored on
  // `firstEngagementAt` (first time a portfolio was saved), fire once
  // each, and are suppressed by snooze/dismiss like every other kind.
  | 'day7_check_in'
  | 'day14_roundup_review'
  | 'day21_first_progress';

export type ReminderPrefs = {
  /** Master switch for in-app reminder cards. Defaults to **true** because
   * these are surfaced on the dashboard the user is already looking at —
   * they are not push, email, or any other silent channel. The opt-in model
   * the first version shipped with (default off) left users with no
   * outbound voice for the first 3-4 weeks of use, which was the single
   * largest retention risk flagged in the panel review. Users can still
   * disable per-kind and snooze any individual card. */
  enabled: boolean;
  kinds: Record<ReminderKind, boolean>;
};

const DEFAULT_PREFS: ReminderPrefs = {
  enabled: true,
  kinds: {
    weekly_check_in: true,
    roundup_expiry: true,
    promo_end: true,
    spare_cash_review: true,
    arrears_check_in: true,
    day7_check_in: true,
    day14_roundup_review: true,
    day21_first_progress: true,
  },
};

type ReminderState = {
  /** Epoch millis of the last time the user actively opened the dashboard. */
  lastDashboardOpenAt?: number;
  /** Epoch millis of last time we showed a weekly_check_in card (so we
   * don't retrigger immediately after dismissal). */
  lastShownAt?: Partial<Record<ReminderKind, number>>;
  /** Until (epoch millis) a given reminder kind is snoozed. */
  snoozedUntil?: Partial<Record<ReminderKind, number>>;
};

async function readPrefs(): Promise<ReminderPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<ReminderPrefs>;
    return {
      enabled: parsed.enabled ?? DEFAULT_PREFS.enabled,
      kinds: { ...DEFAULT_PREFS.kinds, ...(parsed.kinds ?? {}) },
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

async function writePrefs(prefs: ReminderPrefs): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* non-fatal */
  }
}

async function readState(): Promise<ReminderState> {
  try {
    const raw = await AsyncStorage.getItem(STATE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as ReminderState;
  } catch {
    return {};
  }
}

async function writeState(state: ReminderState): Promise<void> {
  try {
    await AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    /* non-fatal */
  }
}

export async function loadReminderPrefs(): Promise<ReminderPrefs> {
  return readPrefs();
}

export async function updateReminderPrefs(
  patch: Partial<ReminderPrefs>
): Promise<ReminderPrefs> {
  const current = await readPrefs();
  const next: ReminderPrefs = {
    enabled: patch.enabled ?? current.enabled,
    kinds: { ...current.kinds, ...(patch.kinds ?? {}) },
  };
  await writePrefs(next);
  return next;
}

export async function snoozeReminder(
  kind: ReminderKind,
  days = 30
): Promise<void> {
  const state = await readState();
  const snoozed = { ...(state.snoozedUntil ?? {}) };
  snoozed[kind] = Date.now() + days * DAY_MS;
  await writeState({ ...state, snoozedUntil: snoozed });
}

export async function markReminderShown(kind: ReminderKind): Promise<void> {
  const state = await readState();
  const last = { ...(state.lastShownAt ?? {}) };
  last[kind] = Date.now();
  await writeState({ ...state, lastShownAt: last });
}

export async function recordDashboardOpen(): Promise<void> {
  const state = await readState();
  await writeState({ ...state, lastDashboardOpenAt: Date.now() });
}

export type DueReminder = {
  kind: ReminderKind;
  /** Short headline copy to display. */
  title: string;
  /** Supporting body copy. */
  body: string;
  /** Higher = more urgent. */
  priority: number;
};

export type ReminderInputs = {
  /** Epoch millis the pending roundup apply intent was created, if any. */
  pendingRoundupApplyCreatedAt?: number | null;
  /** ISO yyyy-mm-dd of the Smart Refinance promo end, if a checkpoint exists. */
  promoEndDateIso?: string | null;
  /** Epoch millis of last active spare-cash commitment decision. Used to
   * decide if a 90-day "still a fit?" reminder is due. */
  spareCashCommitmentDecidedAt?: number | null;
  /** "steady" or "until_i_change" commitments are the risky ones. */
  spareCashCommitmentDurationIsOpenEnded?: boolean;
  /** Epoch millis the user self-declared arrears on at least one debt. If
   * provided, we'll prompt a 30-day "things changed?" check-in so the user
   * has a supportive-but-visible exit route from the arrears UX. */
  arrearsDeclaredAt?: number | null;
  /** Epoch millis the user first had a saved portfolio. Drives the day
   * 7 / 14 / 21 onboarding-cadence reminders. When null (user has not
   * yet saved a portfolio), the outbound-voice reminders stay silent. */
  firstEngagementAt?: number | null;
};

export async function computeDueReminders(
  inputs: ReminderInputs
): Promise<DueReminder[]> {
  const [prefs, state] = await Promise.all([readPrefs(), readState()]);
  if (!prefs.enabled) return [];
  const now = Date.now();
  const due: DueReminder[] = [];

  const isSnoozed = (k: ReminderKind) => {
    const until = state.snoozedUntil?.[k];
    return typeof until === 'number' && until > now;
  };

  // Weekly check-in: if 7+ days since last dashboard open (recorded in a
  // separate storage slot to avoid infinite-self-reference on this visit).
  if (prefs.kinds.weekly_check_in && !isSnoozed('weekly_check_in')) {
    const last = state.lastDashboardOpenAt ?? 0;
    const daysSince = (now - last) / DAY_MS;
    if (last > 0 && daysSince >= 7) {
      // Suppress re-show for 24h after last shown so the card doesn't feel
      // glued to the dashboard.
      const lastShown = state.lastShownAt?.weekly_check_in ?? 0;
      if (now - lastShown > DAY_MS) {
        due.push({
          kind: 'weekly_check_in',
          title: 'A week since we caught up',
          body: 'Quick look at progress and any new opportunities?',
          priority: 1,
        });
      }
    }
  }

  if (
    prefs.kinds.roundup_expiry &&
    !isSnoozed('roundup_expiry') &&
    inputs.pendingRoundupApplyCreatedAt &&
    inputs.pendingRoundupApplyCreatedAt > 0
  ) {
    const ageDays =
      (now - inputs.pendingRoundupApplyCreatedAt) / DAY_MS;
    const daysLeft = ROUNDUP_APPLY_INTENT_EXPIRY_DAYS - ageDays;
    // Nudge in the last 48 hours before silent expiry.
    if (daysLeft > 0 && daysLeft <= 2) {
      due.push({
        kind: 'roundup_expiry',
        title: 'Round-ups waiting to be applied',
        body: `Your pending apply intent expires in ${Math.ceil(
          daysLeft * 24
        )}h — review it before it rolls off.`,
        priority: 3,
      });
    }
  }

  if (
    prefs.kinds.promo_end &&
    !isSnoozed('promo_end') &&
    inputs.promoEndDateIso
  ) {
    const end = Date.parse(inputs.promoEndDateIso);
    if (Number.isFinite(end)) {
      const daysLeft = Math.round((end - now) / DAY_MS);
      // Three nudges: 30d, 14d, 3d out. We implement by checking which band
      // we're in and suppressing if already shown this band.
      const band =
        daysLeft <= 3 ? 3 : daysLeft <= 14 ? 14 : daysLeft <= 30 ? 30 : null;
      if (band != null) {
        const lastShown = state.lastShownAt?.promo_end ?? 0;
        const daysSinceShown = (now - lastShown) / DAY_MS;
        if (daysSinceShown >= 1) {
          due.push({
            kind: 'promo_end',
            title:
              band === 3
                ? 'Promo period ends in days'
                : band === 14
                  ? 'Promo period ending soon'
                  : 'One month left on your promo',
            body:
              band === 3
                ? 'Clear what you can now — the standard APR kicks in shortly.'
                : 'Revisit the transfer plan so the balance is cleared before interest restarts.',
            priority: band === 3 ? 4 : 2,
          });
        }
      }
    }
  }

  if (
    prefs.kinds.spare_cash_review &&
    !isSnoozed('spare_cash_review') &&
    inputs.spareCashCommitmentDurationIsOpenEnded &&
    inputs.spareCashCommitmentDecidedAt &&
    inputs.spareCashCommitmentDecidedAt > 0
  ) {
    const ageDays = (now - inputs.spareCashCommitmentDecidedAt) / DAY_MS;
    if (ageDays >= 90) {
      const lastShown = state.lastShownAt?.spare_cash_review ?? 0;
      if (now - lastShown > 7 * DAY_MS) {
        due.push({
          kind: 'spare_cash_review',
          title: 'Still a fit?',
          body: 'You set your spare-cash commitment 90+ days ago — worth a 30-second check.',
          priority: 2,
        });
      }
    }
  }

  // Arrears recovery loop. Confirmed-arrears users used to be silently
  // locked into the supportive UX forever; this reminder fires 30+ days
  // after they declared arrears (repeating at most monthly) asking if
  // things have stabilised, so the user has a visible path *out* of
  // supportive mode.
  if (
    prefs.kinds.arrears_check_in &&
    !isSnoozed('arrears_check_in') &&
    inputs.arrearsDeclaredAt &&
    inputs.arrearsDeclaredAt > 0
  ) {
    const ageDays = (now - inputs.arrearsDeclaredAt) / DAY_MS;
    if (ageDays >= 30) {
      const lastShown = state.lastShownAt?.arrears_check_in ?? 0;
      if (now - lastShown > 30 * DAY_MS) {
        due.push({
          kind: 'arrears_check_in',
          title: 'Checking in — how are things?',
          body: 'You told us you were behind a month ago. If things have stabilised, you can update it — we’ll adjust the dashboard.',
          priority: 3,
        });
      }
    }
  }

  // First-21-days outbound voice. Only fires if we have a first-engagement
  // anchor (i.e. the user has saved a portfolio). Each kind fires at most
  // once per install — once we've shown it we record `lastShownAt` and the
  // "not already shown" guard keeps it from returning.
  //
  // Why three kinds rather than one generic "welcome check-in"? Because the
  // *content* differs at each stage and is most useful when it matches what
  // has plausibly happened by then:
  //   Day 7  → "still with us?" — zero data requirements, just a return nudge.
  //   Day 14 → roundups have had 1-2 weeks to accumulate, nudge a review.
  //   Day 21 → monthly progress may be ready for the first time.
  if (inputs.firstEngagementAt && inputs.firstEngagementAt > 0) {
    const ageDays = (now - inputs.firstEngagementAt) / DAY_MS;

    const oneShotDue = (
      kind:
        | 'day7_check_in'
        | 'day14_roundup_review'
        | 'day21_first_progress'
    ): boolean => {
      if (!prefs.kinds[kind]) return false;
      if (isSnoozed(kind)) return false;
      const lastShown = state.lastShownAt?.[kind] ?? 0;
      return lastShown <= 0;
    };

    if (ageDays >= 7 && ageDays < 60 && oneShotDue('day7_check_in')) {
      due.push({
        kind: 'day7_check_in',
        title: 'A week in — how are things?',
        // Intentionally calm. The day-7 user is still deciding whether the
        // product is worth their attention; a cheerful "let's get going!"
        // reads as pestering, while a low-key check-in mirrors the tone
        // of the rest of the app.
        body: 'Thirty seconds to confirm balances and see what moved — no pressure if you just want to look.',
        priority: 2,
      });
    }

    if (
      ageDays >= 14 &&
      ageDays < 60 &&
      oneShotDue('day14_roundup_review')
    ) {
      due.push({
        kind: 'day14_roundup_review',
        title: 'Two weeks of spare change',
        body: 'Your round-ups have had a fortnight to add up — worth a quick look before you apply them.',
        priority: 2,
      });
    }

    if (
      ageDays >= 21 &&
      ageDays < 75 &&
      oneShotDue('day21_first_progress')
    ) {
      due.push({
        kind: 'day21_first_progress',
        title: 'Your first progress snapshot may be ready',
        body: 'At ~21 days we have enough to compare months. Take a look and see how things are trending.',
        priority: 3,
      });
    }
  }

  return due.sort((a, b) => b.priority - a.priority);
}
