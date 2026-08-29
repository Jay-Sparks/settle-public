import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import type { MobileApiClient } from '@debtwise/core';
import { useSpareCashMonthly } from './useSpareCashMonthly';

/**
 * useSpareCashCommitment — duration-aware wrapper over useSpareCashMonthly.
 *
 * The spare-cash commitment is the single most consequential affordability
 * decision the user makes, so the loop has four mandatory closure points:
 *
 *   1. commit → local state, server persistence, confirmation
 *   2. pause  → amount goes to £0 but the record stays so we can still
 *               re-prompt the user; server is told amount=0
 *   3. clear  → amount goes to £0, record removed; server is told amount=0
 *   4. expiry → "just this month" rolls over silently in the old loop;
 *               we now surface an explicit `expiredCommitment` that the
 *               dashboard renders as a banner until acknowledged.
 *
 * Three durations:
 *   'just_this_month'  — auto-expires after ~30 days.
 *   'steady'           — no auto-expiry; can be paused/cleared.
 *   'until_i_change'   — same semantics as steady, different framing.
 */

const COMMITMENT_KEY = '@settle/spareCashCommitment.v1';
const EXPIRY_NOTICE_KEY = '@settle/spareCashCommitmentExpiryNotice.v1';

export type SpareCashDuration =
  | 'just_this_month'
  | 'steady'
  | 'until_i_change';

export type SpareCashCommitment = {
  amount: number;
  duration: SpareCashDuration;
  startedAt: number;
  /** If true, the commitment is user-paused but retained so we can still
   * prompt them to resume. `amount` will be 0 while paused; `originalAmount`
   * remembers what they paused from so the Pause CTA can offer a resume. */
  paused?: boolean;
  /** Last non-zero amount the user actively committed. Used by the dashboard
   * paused banner and by review reminders to avoid losing the "was at £X" memory. */
  originalAmount?: number;
};

export type SpareCashExpiryNotice = {
  amount: number;
  duration: SpareCashDuration;
  startedAt: number;
  expiredAt: number;
};

export type SpareCashMutationKind = 'commit' | 'pause' | 'resume' | 'clear';

export type SpareCashMutation = {
  kind: SpareCashMutationKind;
  amount: number;
  duration: SpareCashDuration;
  /** Monotonically increasing counter so consumers (the dashboard toast)
   * can re-animate even if the same kind fires twice in a row. */
  seq: number;
  at: number;
};

function durationExpiryMs(duration: SpareCashDuration): number | null {
  if (duration === 'just_this_month') {
    return 30 * 24 * 60 * 60 * 1000;
  }
  return null;
}

function loadCommitment(): Promise<SpareCashCommitment | null> {
  return AsyncStorage.getItem(COMMITMENT_KEY).then((raw) => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<SpareCashCommitment> | null;
      if (
        !parsed ||
        typeof parsed.amount !== 'number' ||
        typeof parsed.startedAt !== 'number' ||
        typeof parsed.duration !== 'string'
      ) {
        return null;
      }
      return parsed as SpareCashCommitment;
    } catch {
      return null;
    }
  });
}

async function writeCommitment(c: SpareCashCommitment): Promise<void> {
  try {
    await AsyncStorage.setItem(COMMITMENT_KEY, JSON.stringify(c));
  } catch {
    /* non-fatal */
  }
}

async function clearLocalCommitment(): Promise<void> {
  try {
    await AsyncStorage.removeItem(COMMITMENT_KEY);
  } catch {
    /* non-fatal */
  }
}

async function loadExpiryNotice(): Promise<SpareCashExpiryNotice | null> {
  try {
    const raw = await AsyncStorage.getItem(EXPIRY_NOTICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SpareCashExpiryNotice> | null;
    if (
      !parsed ||
      typeof parsed.amount !== 'number' ||
      typeof parsed.duration !== 'string' ||
      typeof parsed.startedAt !== 'number' ||
      typeof parsed.expiredAt !== 'number'
    ) {
      return null;
    }
    return parsed as SpareCashExpiryNotice;
  } catch {
    return null;
  }
}

async function writeExpiryNotice(n: SpareCashExpiryNotice): Promise<void> {
  try {
    await AsyncStorage.setItem(EXPIRY_NOTICE_KEY, JSON.stringify(n));
  } catch {
    /* non-fatal */
  }
}

async function clearExpiryNotice(): Promise<void> {
  try {
    await AsyncStorage.removeItem(EXPIRY_NOTICE_KEY);
  } catch {
    /* non-fatal */
  }
}

type UseSpareCashCommitmentArgs = {
  /** Optional logged-in user id — enables server persistence. */
  userId?: string | null;
  /** Optional API client — enables server persistence. */
  apiClient?: MobileApiClient | null;
};

export function useSpareCashCommitment(
  args: UseSpareCashCommitmentArgs = {}
): {
  spareCashMonthly: number;
  commitment: SpareCashCommitment | null;
  /** When non-null, the UI should render an explicit "your commitment ended"
   * banner. Cleared by {@link acknowledgeExpiry} or by a fresh commit. */
  expiredCommitment: SpareCashExpiryNotice | null;
  acknowledgeExpiry: () => Promise<void>;
  /** Monotonic sequence of mutations, for transient toasts. */
  lastMutation: SpareCashMutation | null;
  commitAmount: (amount: number, duration: SpareCashDuration) => Promise<void>;
  pauseCommitment: () => Promise<void>;
  resumeCommitment: () => Promise<void>;
  clearCommitment: () => Promise<void>;
  hydrated: boolean;
} {
  const { userId, apiClient } = args;
  const { spareCashMonthly, setSpareCashMonthly, hydrated: numHydrated } =
    useSpareCashMonthly();
  const [commitment, setCommitment] = useState<SpareCashCommitment | null>(
    null
  );
  const [expiredCommitment, setExpiredCommitment] =
    useState<SpareCashExpiryNotice | null>(null);
  const [lastMutation, setLastMutation] = useState<SpareCashMutation | null>(
    null
  );
  const [mutationSeq, setMutationSeq] = useState(0);
  const [hydrated, setHydrated] = useState(false);

  // Best-effort server sync. Never throws to the caller — the local copy
  // remains the source of truth for the repayment engine, and transient
  // connectivity should not silently fail a commit.
  const pushToServer = useCallback(
    async (amount: number) => {
      const uid = userId?.trim();
      if (!uid || !apiClient) return;
      try {
        await apiClient.commitSpareCashToPlan(uid, amount);
      } catch {
        /* non-fatal */
      }
    },
    [userId, apiClient]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [loaded, notice] = await Promise.all([
        loadCommitment(),
        loadExpiryNotice(),
      ]);
      if (cancelled) return;
      if (loaded) {
        const expiry = durationExpiryMs(loaded.duration);
        if (
          expiry != null &&
          !loaded.paused &&
          Date.now() - loaded.startedAt > expiry
        ) {
          // Auto-expire "just this month" — but don't swallow it silently.
          const next: SpareCashExpiryNotice = {
            amount: loaded.amount,
            duration: loaded.duration,
            startedAt: loaded.startedAt,
            expiredAt: Date.now(),
          };
          setSpareCashMonthly(0);
          await Promise.all([
            clearLocalCommitment(),
            writeExpiryNotice(next),
            pushToServer(0),
          ]);
          if (!cancelled) {
            setCommitment(null);
            setExpiredCommitment(next);
          }
        } else {
          setCommitment(loaded);
          if (notice) setExpiredCommitment(notice);
        }
      } else if (notice) {
        setExpiredCommitment(notice);
      }
      if (!cancelled) setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [setSpareCashMonthly, pushToServer]);

  const commitAmount = useCallback(
    async (amount: number, duration: SpareCashDuration) => {
      setSpareCashMonthly(amount);
      const next: SpareCashCommitment = {
        amount,
        duration,
        startedAt: Date.now(),
        paused: false,
        originalAmount: amount > 0 ? amount : undefined,
      };
      setCommitment(next);
      setExpiredCommitment(null);
      const nextSeq = mutationSeq + 1;
      setMutationSeq(nextSeq);
      setLastMutation({
        kind: 'commit',
        amount,
        duration,
        seq: nextSeq,
        at: Date.now(),
      });
      await Promise.all([
        writeCommitment(next),
        clearExpiryNotice(),
        pushToServer(amount),
      ]);
    },
    [setSpareCashMonthly, mutationSeq, pushToServer]
  );

  const pauseCommitment = useCallback(async () => {
    // Compute the new shape from the current local state up-front so we
    // don't rely on reading back through the setter (which TypeScript can
    // not narrow across the closure boundary).
    const prev = commitment;
    setSpareCashMonthly(0);
    const next: SpareCashCommitment | null = prev
      ? {
          ...prev,
          amount: 0,
          paused: true,
          // Keep startedAt intact so review-reminder age calculations
          // continue measuring from the original commit date. This is a
          // behaviour fix: the old path reset startedAt on pause, which
          // permanently disabled the 90-day "still a fit?" reminder.
          originalAmount:
            prev.originalAmount ?? (prev.amount > 0 ? prev.amount : undefined),
        }
      : null;
    setCommitment(next);
    const nextSeq = mutationSeq + 1;
    setMutationSeq(nextSeq);
    setLastMutation({
      kind: 'pause',
      amount: 0,
      duration: next?.duration ?? 'just_this_month',
      seq: nextSeq,
      at: Date.now(),
    });
    if (next) {
      await writeCommitment(next);
    }
    await pushToServer(0);
  }, [commitment, setSpareCashMonthly, mutationSeq, pushToServer]);

  const resumeCommitment = useCallback(async () => {
    const prev = commitment;
    if (!prev || !prev.paused) return;
    const restoreTo = prev.originalAmount ?? 0;
    if (restoreTo <= 0) return;
    const next: SpareCashCommitment = {
      ...prev,
      amount: restoreTo,
      paused: false,
    };
    setCommitment(next);
    setSpareCashMonthly(restoreTo);
    const nextSeq = mutationSeq + 1;
    setMutationSeq(nextSeq);
    setLastMutation({
      kind: 'resume',
      amount: restoreTo,
      duration: next.duration,
      seq: nextSeq,
      at: Date.now(),
    });
    await writeCommitment(next);
    await pushToServer(restoreTo);
  }, [commitment, setSpareCashMonthly, mutationSeq, pushToServer]);

  const clearCommitment = useCallback(async () => {
    setSpareCashMonthly(0);
    const prevDuration = commitment?.duration ?? 'just_this_month';
    setCommitment(null);
    setExpiredCommitment(null);
    const nextSeq = mutationSeq + 1;
    setMutationSeq(nextSeq);
    setLastMutation({
      kind: 'clear',
      amount: 0,
      duration: prevDuration,
      seq: nextSeq,
      at: Date.now(),
    });
    await Promise.all([
      clearLocalCommitment(),
      clearExpiryNotice(),
      pushToServer(0),
    ]);
  }, [setSpareCashMonthly, mutationSeq, pushToServer, commitment?.duration]);

  const acknowledgeExpiry = useCallback(async () => {
    setExpiredCommitment(null);
    await clearExpiryNotice();
  }, []);

  return {
    spareCashMonthly,
    commitment,
    expiredCommitment,
    acknowledgeExpiry,
    lastMutation,
    commitAmount,
    pauseCommitment,
    resumeCommitment,
    clearCommitment,
    hydrated: numHydrated && hydrated,
  };
}

export function labelForDuration(d: SpareCashDuration): string {
  if (d === 'just_this_month') return 'Just this month';
  if (d === 'steady') return 'Steady monthly';
  return 'Until I change it';
}
