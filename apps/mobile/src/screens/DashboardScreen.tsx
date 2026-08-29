import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type {
  CandidateDebt,
  Debt,
  GetMonthlyProgressSummaryResponse,
  MobileApiClient,
  PayoffResult,
  PortfolioDashboardStats,
} from '@debtwise/core';
import {
  calculatePayoff,
  detectPrimaryDebtOpportunity,
  effectiveAprForDebt,
  hasAnyArrears,
  RESTRUCTURE_TRIGGER_CTA_LABEL,
  type Opportunity,
} from '@debtwise/core';
import { RepaymentTimelineChart } from '../components/RepaymentTimelineChart';
import { DebtHelpSignpost } from '../components/DebtHelpSignpost';
import {
  deriveNextStep,
  NextStepCard,
  type NextStepAction,
  type NextStepKind,
} from '../components/NextStepCard';
import {
  activeSnoozedKinds,
  loadNextStepSnoozes,
  snoozeNextStepKind,
  type SnoozeMap,
} from '../utils/nextStepSnooze';
import { RefinanceCheckpointCard } from '../components/RefinanceCheckpointCard';
import { ArrearsDetectionModal } from '../components/ArrearsDetectionModal';
import { TermTooltip } from '../ui/TermTooltip';
import { useRepaymentMetrics } from '../hooks/useRepaymentMetrics';
import { useRoundupData } from '../hooks/useRoundupData';
import { useRestructureTriggerBanner } from '../hooks/useRestructureTriggerBanner';
import { useSpareCashCommitment } from '../hooks/useSpareCashCommitment';
import { useStrategyExtraMonthly } from '../hooks/useStrategyExtraMonthly';
import { useStrategyGoal } from '../hooks/useStrategyGoal';
import { debtCardTitle } from '../debt/debtCardTitle';
import { theme } from '../ui/theme';
import { ScreenSafeArea } from '../ui/ScreenSafeArea';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import {
  COMMISSION_DISCLOSURE_SHORT,
  RESTRUCTURE_V1_DISCLAIMERS,
} from '../copy/productPositioning';
import {
  clearRefinanceCheckpoint,
  loadRefinanceCheckpoint,
  phaseForCheckpoint,
  shouldSuppressRefinancePromotion,
  updateRefinanceCheckpoint,
  type RefinanceCheckpoint,
} from '../utils/refinanceCheckpointStore';
import {
  detectPassiveArrearsSignal,
  hasDismissedPassiveArrearsThisMonth,
  rememberPassiveArrearsDismissal,
} from '../utils/passiveArrearsDetection';
import {
  clearArrearsDeclaredAt,
  loadArrearsDeclaredAt,
  recordArrearsDeclared,
} from '../utils/arrearsRecovery';
import {
  loadFirstEngagementAt,
  recordFirstEngagementIfAbsent,
} from '../utils/firstEngagement';
import {
  clearFirstSessionWowSnapshot,
  loadFirstSessionWowSnapshot,
  type FirstSessionWowSnapshot,
} from '../utils/firstSessionWowSnapshot';
import { buildStrategyReasoning } from '../utils/strategyReasoning';
import { RemindersCard } from '../components/RemindersCard';
import {
  computeDueReminders,
  loadReminderPrefs,
  markReminderShown,
  recordDashboardOpen,
  snoozeReminder,
  updateReminderPrefs,
  type DueReminder,
  type ReminderKind,
} from '../utils/reminders';

const OPT_IN_DISMISSED_KEY = '@settle/remindersOptInDismissed.v1';

function portfolioDebtsToEngine(debts: CandidateDebt[]): Debt[] {
  return debts.map((d) => ({
    id: d.id,
    name: d.name,
    balance: d.balance,
    apr: d.apr,
    minimumPayment: d.minimumPayment,
    type: d.type,
    remainingTermMonths: d.remainingTermMonths,
    interestFreeUntil: d.interestFreeUntil,
    promotionalApr: d.promotionalApr,
    standardApr: d.standardApr,
    overpaymentAllowed: d.overpaymentAllowed,
    overpaymentEffect: d.overpaymentEffect,
    overpaymentFeePercent: d.overpaymentFeePercent,
    earlyRepaymentCharge: d.earlyRepaymentCharge,
    balanceTransferFeePercent: d.balanceTransferFeePercent,
    minimumPaymentPercent: d.minimumPaymentPercent,
    balanceTransferPromoMonths: d.balanceTransferPromoMonths,
    balanceTransferDurationMonths: d.balanceTransferDurationMonths,
    creditCardBalanceKind: d.creditCardBalanceKind,
  }));
}

type TrajectoryStatus = 'healthy' | 'neutral' | 'slow' | 'unsustainable';

function deriveTrajectoryStatus(
  baseline: PayoffResult | null,
  strategy: PayoffResult | null,
  extraMonthly: number
): TrajectoryStatus {
  if (!baseline || !strategy) return 'neutral';
  if (
    baseline.veryLongRepaymentPeriod === true ||
    strategy.veryLongRepaymentPeriod === true
  ) {
    return 'unsustainable';
  }
  const monthsSaved = baseline.monthsToPayoff - strategy.monthsToPayoff;
  if (extraMonthly <= 0 && monthsSaved === 0) return 'neutral';
  if (monthsSaved >= 3 || extraMonthly >= 25) return 'healthy';
  if (extraMonthly >= 8 && monthsSaved >= 1) return 'healthy';
  return 'slow';
}

function opportunityIsMeaningful(opp: Opportunity): boolean {
  return opp.interestSaved >= 180 || opp.monthsSaved >= 6;
}

function prioritisationLabel(goal: 'reduce_time' | 'reduce_payments'): string {
  if (goal === 'reduce_payments') {
    return 'Prioritisation: easing monthly pressure first (in this model)';
  }
  return 'Prioritisation: highest interest first (avalanche)';
}

/**
 * Short bullets so users see when payoff modeling uses debt-specific promo /
 * overpayment settings. Only includes lines when those fields are present and
 * meaningful (no generic filler).
 */
function strategyModelingAssumptionLines(debts: CandidateDebt[]): string[] {
  const lines: string[] = [];
  const now = Date.now();

  const activePromoCards = debts.filter((d) => {
    if (d.type !== 'credit_card' || !d.interestFreeUntil?.trim()) return false;
    const until = new Date(d.interestFreeUntil);
    return (
      !Number.isNaN(until.getTime()) && until.getTime() > now
    );
  });

  if (activePromoCards.length === 1) {
    const until = new Date(activePromoCards[0]!.interestFreeUntil!);
    const dateStr = until.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    lines.push(`Includes your 0% promo ending ${dateStr}`);
  } else {
    for (const d of activePromoCards) {
      const until = new Date(d.interestFreeUntil!);
      const dateStr = until.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      lines.push(`Includes 0% promo on ${d.name} ending ${dateStr}`);
    }
  }

  for (const d of debts) {
    if (d.type !== 'loan' && d.type !== 'bnpl') continue;
    if (d.overpaymentAllowed === false || d.balance <= 0) continue;
    if (!d.overpaymentEffect) continue;
    if (d.overpaymentEffect === 'reduce_term') {
      lines.push(`Assumes overpayments on ${d.name} shorten the term`);
    } else if (d.overpaymentEffect === 'reduce_payment') {
      lines.push(`Assumes overpayments on ${d.name} reduce monthly payments`);
    } else {
      lines.push(
        `Assumes overpayments on ${d.name} split between term and payment`
      );
    }
  }

  const maxLines = 6;
  if (lines.length <= maxLines) return lines;
  return [
    ...lines.slice(0, maxLines),
    `+ ${lines.length - maxLines} more in your debt details`,
  ];
}

function hasDashboardProgressData(
  s: GetMonthlyProgressSummaryResponse | null
): boolean {
  if (!s?.available) return false;
  return s.observedBankData || s.hasComparablePriorMonth;
}

function monthlyProgressSummaryLines(
  s: GetMonthlyProgressSummaryResponse
): string[] {
  const lines: string[] = [];
  if (s.monthsDeltaVsPriorMonth > 0) {
    const n = s.monthsDeltaVsPriorMonth;
    lines.push(
      n === 1
        ? 'About 1 month closer to debt-free vs your last snapshot'
        : `About ${n} months closer to debt-free vs your last snapshot`
    );
  }
  if (s.overpaymentDetected) {
    lines.push('Above-minimum payments seen on linked accounts (last ~30 days)');
  }
  if (s.debtReductionVsPrior != null && s.debtReductionVsPrior > 1) {
    lines.push(
      `Total balance down ~£${Math.round(s.debtReductionVsPrior)} vs your prior snapshot`
    );
  }
  if (lines.length === 0 && s.hasComparablePriorMonth) {
    lines.push('Payoff timing is similar to your last snapshot');
  }
  return lines;
}

function opportunityLeadCopy(opp: Opportunity): string {
  const pounds = Math.round(Math.max(0, opp.interestSaved));
  if (opp.interestSaved >= 180) {
    return `This could save about £${pounds.toLocaleString()} in interest — in this model`;
  }
  if (opp.monthsSaved >= 6) {
    return `This could finish about ${opp.monthsSaved} months sooner — in this model`;
  }
  return `This could save about £${pounds.toLocaleString()} — in this model`;
}

/** Plain-language graph headline (value story lives here, not in a second warning card) */
function graphComparisonHeadline(
  trajectoryStatus: TrajectoryStatus,
  monthsSavedVsBaseline: number
): string {
  if (trajectoryStatus === 'unsustainable') {
    return 'How your approach compares to paying only the minimum each month';
  }
  if (monthsSavedVsBaseline >= 3) {
    return 'Your approach clears debt much faster than minimum payments alone';
  }
  if (monthsSavedVsBaseline >= 1) {
    return 'Your approach pays down debt faster than minimum payments alone';
  }
  return 'Your current approach compared with paying only minimums';
}

/**
 * Optional line below graph when it adds something the headline does not (no unsustainable — that uses the structured risk block).
 */
function pickSupplementaryInsight(args: {
  trajectoryStatus: TrajectoryStatus;
  debtOpportunity: Opportunity | null;
  monthsSavedVsBaseline: number;
}): string | null {
  const { trajectoryStatus, debtOpportunity, monthsSavedVsBaseline } = args;
  if (trajectoryStatus === 'unsustainable') return null;

  if (debtOpportunity && debtOpportunity.interestSaved >= 180) {
    const p = Math.round(Math.max(0, debtOpportunity.interestSaved));
    return `You could save about £${p.toLocaleString()} in interest`;
  }
  if (debtOpportunity && debtOpportunity.monthsSaved >= 6) {
    const m = debtOpportunity.monthsSaved;
    if (m >= 18) {
      const y = Math.max(1, Math.round(m / 12));
      return `You're about ${y} year${y === 1 ? '' : 's'} sooner than minimum payments only`;
    }
    return `You're about ${m} months sooner than minimum payments only`;
  }
  if (debtOpportunity && opportunityIsMeaningful(debtOpportunity)) {
    return opportunityLeadCopy(debtOpportunity);
  }
  if (monthsSavedVsBaseline >= 12) {
    const y = Math.floor(monthsSavedVsBaseline / 12);
    const rem = monthsSavedVsBaseline % 12;
    if (rem === 0 && y >= 1) {
      return `You're about ${y} year${y === 1 ? '' : 's'} sooner than minimum payments only`;
    }
  }
  return null;
}

const OBSERVED_BANNER_DISMISSED_KEY = 'observed_progress_banner_dismissed_v1';

async function loadDismissedObservedBannerKeys(): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(OBSERVED_BANNER_DISMISSED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

async function persistDismissedObservedBannerKey(key: string): Promise<void> {
  const s = await loadDismissedObservedBannerKeys();
  s.add(key);
  const list = [...s].slice(-80);
  await AsyncStorage.setItem(
    OBSERVED_BANNER_DISMISSED_KEY,
    JSON.stringify(list)
  );
}

type Props = {
  userId?: string;
  apiClient?: MobileApiClient | null;
  confirmedDebts: CandidateDebt[];
  dashboard: PortfolioDashboardStats | null;
  onOpenDebt?: (debt: CandidateDebt) => void;
  onExploreOptimisation?: () => void;
  /** Prefer over {@link onExploreOptimisation} for empty-state “Add a debt”. */
  onAddDebt?: () => void;
  onOpenMonthlyProgress?: () => void;
  onOpenRoundups?: () => void;
  publicDemo?: boolean;
  onPortfolioUpdated?: (
    debts: CandidateDebt[],
    dashboard: PortfolioDashboardStats
  ) => void;
};

const DASHBOARD_COMPACT_KEY = '@settle/dashboardCompactMode.v1';

export const DashboardScreen: React.FC<Props> = ({
  userId,
  apiClient,
  confirmedDebts,
  dashboard: _dashboard,
  onOpenDebt,
  onExploreOptimisation,
  onAddDebt,
  onOpenMonthlyProgress,
  onOpenRoundups,
  publicDemo = false,
  onPortfolioUpdated,
}) => {
  const [observedBanner, setObservedBanner] = useState<{
    title: string;
    subtitle: string;
    key: string;
  } | null>(null);
  const [monthlyProgress, setMonthlyProgress] =
    useState<GetMonthlyProgressSummaryResponse | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [refinanceCheckpoint, setRefinanceCheckpoint] =
    useState<RefinanceCheckpoint | null>(null);
  const [arrearsModalOpen, setArrearsModalOpen] = useState(false);
  const [arrearsDeclaredAt, setArrearsDeclaredAt] = useState<number | null>(
    null
  );
  const [arrearsRecoveryBusy, setArrearsRecoveryBusy] = useState(false);
  const [firstEngagementAt, setFirstEngagementAt] = useState<number | null>(
    null
  );
  const [reasoningOpen, setReasoningOpen] = useState(false);
  // Fix 3 — compact mode collapses the dashboard to a single status surface
  // (next step + hero + "See full picture"). Passive / overwhelmed users
  // land here by default on repeat sessions once toggled on.
  const [compactMode, setCompactMode] = useState<boolean | null>(null);
  // First-session wow snapshot — the headline numbers from the Portfolio
  // Discovery screen, pinned so the first dashboard landing can show a short
  // acknowledgement card. Consumed on dismiss.
  const [wowSnapshot, setWowSnapshot] =
    useState<FirstSessionWowSnapshot | null>(null);

  const { roundups, roundupsMonthly, summary: roundupSummary } = useRoundupData(
    userId?.trim() ? userId : null,
    apiClient ?? null
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      if (!userId?.trim() || !apiClient || confirmedDebts.length === 0) {
        setObservedBanner(null);
        setMonthlyProgress(null);
        setRefinanceCheckpoint(null);
        return () => {
          cancelled = true;
        };
      }
      void (async () => {
        try {
          const [dismissed, summary, checkpoint] = await Promise.all([
            loadDismissedObservedBannerKeys(),
            apiClient.getMonthlyProgressSummary(userId).catch(() => null),
            loadRefinanceCheckpoint(userId, apiClient).catch(() => null),
          ]);
          if (cancelled) return;
          setMonthlyProgress(summary);
          setRefinanceCheckpoint(checkpoint);
          const r = await apiClient.getObservedProgress(userId);
          if (cancelled) return;
          if (
            r.bannerTitle &&
            r.bannerKey &&
            !dismissed.has(r.bannerKey)
          ) {
            setObservedBanner({
              title: r.bannerTitle,
              subtitle: r.bannerSubtitle ?? '',
              key: r.bannerKey,
            });
          } else {
            setObservedBanner(null);
          }
        } catch {
          if (!cancelled) {
            setObservedBanner(null);
            setMonthlyProgress(null);
            setRefinanceCheckpoint(null);
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [userId, apiClient, confirmedDebts.length])
  );

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(DASHBOARD_COMPACT_KEY).then((raw) => {
      if (cancelled) return;
      setCompactMode(raw === '1');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadFirstSessionWowSnapshot().then((snap) => {
      if (cancelled) return;
      setWowSnapshot(snap);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const dismissWowSnapshot = useCallback(() => {
    setWowSnapshot(null);
    void clearFirstSessionWowSnapshot();
  }, []);

  const setCompactModePersisted = useCallback((value: boolean) => {
    setCompactMode(value);
    void AsyncStorage.setItem(DASHBOARD_COMPACT_KEY, value ? '1' : '0');
  }, []);

  // Reminders — opt-in in-app nudges (weekly check-in, roundup expiry,
  // promo end, etc.). Spare-cash review reminders are computed in the shared
  // reminder module but filtered out here for v1 UX. No native push yet; all
  // surfaces are rendered on this dashboard via RemindersCard.
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [remindersLoaded, setRemindersLoaded] = useState(false);
  const [optInDismissed, setOptInDismissed] = useState(false);
  const [dueReminders, setDueReminders] = useState<DueReminder[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [prefs, dismissed] = await Promise.all([
        loadReminderPrefs(),
        AsyncStorage.getItem(OPT_IN_DISMISSED_KEY),
      ]);
      if (cancelled) return;
      setRemindersEnabled(prefs.enabled);
      setOptInDismissed(dismissed === '1');
      setRemindersLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const aprAsOf = useMemo(() => new Date(), []);

  const { extraMonthly: strategyExtraMonthly } = useStrategyExtraMonthly();
  const { commitment: spareCashCommitment } = useSpareCashCommitment({
    userId: userId?.trim() ? userId : null,
    apiClient: apiClient ?? null,
  });
  const { goal: strategyGoal } = useStrategyGoal();

  useEffect(() => {
    if (!remindersLoaded) return;
    let cancelled = false;
    const pendingApplyCreatedAtIso = roundupSummary?.pendingRoundupApply?.createdAt;
    const pendingApplyCreatedAtMs = pendingApplyCreatedAtIso
      ? Date.parse(pendingApplyCreatedAtIso) || null
      : null;
    // Paused commitments still count as "open-ended" for review-reminder
    // purposes — that's the whole point of keeping the record around.
    const spareCashOpenEnded =
      !!spareCashCommitment &&
      (spareCashCommitment.duration === 'steady' ||
        spareCashCommitment.duration === 'until_i_change') &&
      (spareCashCommitment.amount > 0 || spareCashCommitment.paused === true);
    void (async () => {
      const result = await computeDueReminders({
        pendingRoundupApplyCreatedAt: pendingApplyCreatedAtMs,
        promoEndDateIso: refinanceCheckpoint?.promoEndDate ?? null,
        spareCashCommitmentDecidedAt: spareCashCommitment?.startedAt ?? null,
        spareCashCommitmentDurationIsOpenEnded: spareCashOpenEnded,
        // `arrearsDeclaredAt` is null whenever the user is not in arrears
        // (the dedicated sync effect clears it), so we don't need a
        // separate inArrears gate here.
        arrearsDeclaredAt,
        firstEngagementAt,
      });
      if (cancelled) return;
      const visibleReminders = result.filter((r) => r.kind !== 'spare_cash_review');
      setDueReminders(visibleReminders);
      if (visibleReminders[0]) {
        void markReminderShown(visibleReminders[0].kind);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    remindersLoaded,
    remindersEnabled,
    roundupSummary?.pendingRoundupApply?.createdAt,
    refinanceCheckpoint?.promoEndDate,
    spareCashCommitment?.duration,
    spareCashCommitment?.amount,
    spareCashCommitment?.paused,
    spareCashCommitment?.startedAt,
    arrearsDeclaredAt,
    firstEngagementAt,
  ]);

  useEffect(() => {
    if (!remindersEnabled) return;
    void recordDashboardOpen();
  }, [remindersEnabled]);

  // First-engagement anchor. The day 7 / 14 / 21 outbound-voice reminders
  // are anchored on the first time a saved portfolio existed — NOT on
  // account creation — so users who sign up and bounce aren't nudged
  // about progress they don't have. Once stamped this never updates;
  // reinstalls on the same device keep the same anchor.
  useEffect(() => {
    let cancelled = false;
    const hasPortfolio = confirmedDebts.length > 0;
    void (async () => {
      const existing = await loadFirstEngagementAt();
      if (existing) {
        if (!cancelled) setFirstEngagementAt(existing);
        return;
      }
      if (!hasPortfolio) return;
      const stamped = await recordFirstEngagementIfAbsent(true);
      if (!cancelled && stamped) setFirstEngagementAt(stamped);
    })();
    return () => {
      cancelled = true;
    };
  }, [confirmedDebts.length]);

  const handleEnableReminders = useCallback(() => {
    setRemindersEnabled(true);
    void updateReminderPrefs({ enabled: true });
    void recordDashboardOpen();
  }, []);

  const handleDismissOptIn = useCallback(() => {
    setOptInDismissed(true);
    void AsyncStorage.setItem(OPT_IN_DISMISSED_KEY, '1');
  }, []);

  const handleReminderSnooze = useCallback((kind: ReminderKind) => {
    void snoozeReminder(kind, 30);
    setDueReminders((prev) => prev.filter((r) => r.kind !== kind));
  }, []);

  const handleReminderDismiss = useCallback((kind: ReminderKind) => {
    void snoozeReminder(kind, 1);
    setDueReminders((prev) => prev.filter((r) => r.kind !== kind));
  }, []);

  // Ref pattern so we can call `handleArrearsRecovered` from
  // `handleReminderCta` below without a TDZ/self-reference ordering problem
  // (the recovery handler is defined further down, after `inArrears` is
  // known).
  const arrearsRecoveryInvokerRef = useRef<(() => void) | null>(null);

  const handleReminderCta = useCallback(
    (kind: ReminderKind) => {
      handleReminderDismiss(kind);
      if (kind === 'roundup_expiry') {
        onOpenRoundups?.();
      } else if (kind === 'promo_end') {
        onExploreOptimisation?.();
      } else if (kind === 'weekly_check_in') {
        // Loop-integrity fix: the weekly check-in CTA previously only dismissed
        // the card. Route to the full MonthlyProgressScreen so the nudge
        // actually opens the surface that justifies the reminder.
        onOpenMonthlyProgress?.();
      } else if (kind === 'arrears_check_in') {
        arrearsRecoveryInvokerRef.current?.();
      } else if (kind === 'day7_check_in') {
        // Day-7 nudge: there's nothing specific to do beyond opening the
        // dashboard, which is where the user already is when they tap
        // the CTA. Dismissing (above) closes the card. We open monthly
        // progress as a low-risk secondary surface so the tap feels
        // rewarded rather than silently consumed.
        onOpenMonthlyProgress?.();
      } else if (kind === 'day14_roundup_review') {
        onOpenRoundups?.();
      } else if (kind === 'day21_first_progress') {
        onOpenMonthlyProgress?.();
      }
    },
    [
      handleReminderDismiss,
      onOpenRoundups,
      onExploreOptimisation,
      onOpenMonthlyProgress,
    ]
  );

  const engineDebts = useMemo(
    () => portfolioDebtsToEngine(confirmedDebts),
    [confirmedDebts]
  );

  const baselinePayoff = useMemo(() => {
    if (confirmedDebts.length === 0) return null;
    return calculatePayoff(engineDebts, 0, {
      strategyGoal,
      assumeBalanceTransfers: false,
      creditCardMinimumMode: 'interest_plus_percentage_with_floor',
    });
  }, [engineDebts, confirmedDebts.length, strategyGoal]);

  const strategyPayoff = useMemo(() => {
    if (confirmedDebts.length === 0) return null;
    return calculatePayoff(engineDebts, strategyExtraMonthly, {
      strategyGoal,
      roundupsMonthly,
      spareCashMonthly: 0,
    });
  }, [
    engineDebts,
    strategyExtraMonthly,
    confirmedDebts.length,
    strategyGoal,
    roundupsMonthly,
  ]);

  const { loading, monthsToDebtFree, debtFreeDate } = useRepaymentMetrics(
    confirmedDebts,
    strategyExtraMonthly,
    strategyGoal,
    roundupsMonthly,
    0
  );

  const totalExtraTowardDebt = strategyExtraMonthly + roundupsMonthly;

  const trajectoryStatus = useMemo(
    () =>
      deriveTrajectoryStatus(
        baselinePayoff,
        strategyPayoff,
        totalExtraTowardDebt
      ),
    [baselinePayoff, strategyPayoff, totalExtraTowardDebt]
  );

  const monthsSavedVsBaseline = useMemo(() => {
    if (!baselinePayoff || !strategyPayoff) return 0;
    return Math.max(
      0,
      baselinePayoff.monthsToPayoff - strategyPayoff.monthsToPayoff
    );
  }, [baselinePayoff, strategyPayoff]);

  const debtOpportunity = useMemo(
    () =>
      confirmedDebts.length === 0
        ? null
        : detectPrimaryDebtOpportunity({
            debts: engineDebts,
            strategyGoal,
          }),
    [engineDebts, confirmedDebts.length, strategyGoal]
  );

  const { banner: restructureBanner, onCtaPress: onRestructureCta } =
    useRestructureTriggerBanner({
      userId: userId?.trim() ?? null,
      engineDebts,
      monthlyProgress,
      detectedSpare: null,
      spareCashMonthly: 0,
    });

  // Keep all hooks above the early loading-return to satisfy the Rules of
  // Hooks — otherwise the hook order changes when `loading` flips false on a
  // later render, which React will warn about.
  const hasDebts = confirmedDebts.length > 0;
  const strategyModelingNotes = useMemo(
    () => strategyModelingAssumptionLines(confirmedDebts),
    [confirmedDebts]
  );
  const inArrears = useMemo(
    () => hasAnyArrears(confirmedDebts),
    [confirmedDebts]
  );
  const pendingRoundupBalance = useMemo(() => {
    if (!roundups.enabled) return 0;
    const raw = roundupSummary?.roundupBalance ?? 0;
    return Number.isFinite(raw) ? Math.max(0, raw) : 0;
  }, [roundups.enabled, roundupSummary?.roundupBalance]);

  const [nextStepSnoozes, setNextStepSnoozes] = useState<SnoozeMap>({});
  useEffect(() => {
    let cancelled = false;
    void loadNextStepSnoozes().then((m) => {
      if (!cancelled) setNextStepSnoozes(m);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const activeSnoozes = useMemo(
    () => activeSnoozedKinds(nextStepSnoozes),
    [nextStepSnoozes]
  );
  const handleNextStepSnooze = useCallback(async (kind: NextStepKind) => {
    const updated = await snoozeNextStepKind(kind, 30);
    setNextStepSnoozes(updated);
  }, []);

  const nextStep = useMemo(
    () =>
      hasDebts && !publicDemo
        ? deriveNextStep({
            debts: confirmedDebts,
            roundupsEnabled: roundups.enabled,
            roundupBalancePendingApply: pendingRoundupBalance,
            snoozedKinds: activeSnoozes,
          })
        : null,
    [
      hasDebts,
      confirmedDebts,
      roundups.enabled,
      pendingRoundupBalance,
      activeSnoozes,
      publicDemo,
    ]
  );

  const reasoning = useMemo(
    () =>
      hasDebts
        ? buildStrategyReasoning({
            debts: confirmedDebts,
            strategyGoal,
          })
        : [],
    [hasDebts, confirmedDebts, strategyGoal]
  );

  // Arrears recovery loop: keep `arrearsDeclaredAt` synchronised with
  // whether any debt is currently flagged. If the user is no longer in
  // arrears we clear the stamp (they've self-recovered); otherwise, if
  // they are in arrears and we don't have a stamp yet (e.g. they declared
  // before this loop existed) we backfill it to "now" so the 30-day check-in
  // still fires.
  useEffect(() => {
    const uid = userId?.trim();
    if (!uid) {
      setArrearsDeclaredAt(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      if (!inArrears) {
        await clearArrearsDeclaredAt(uid);
        if (!cancelled) setArrearsDeclaredAt(null);
        return;
      }
      const existing = await loadArrearsDeclaredAt(uid);
      if (existing) {
        if (!cancelled) setArrearsDeclaredAt(existing);
        return;
      }
      const now = Date.now();
      await recordArrearsDeclared(uid, now);
      if (!cancelled) setArrearsDeclaredAt(now);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, inArrears]);

  // Fix 5 — passive arrears detection: open the soft modal when signals say
  // so AND the user hasn't declared arrears AND hasn't dismissed this month.
  useEffect(() => {
    let cancelled = false;
    if (!userId?.trim() || !hasDebts || inArrears) {
      setArrearsModalOpen(false);
      return () => {
        cancelled = true;
      };
    }
    const signal = detectPassiveArrearsSignal({
      debts: confirmedDebts,
      summary: monthlyProgress,
    });
    if (!signal.shouldPrompt) {
      setArrearsModalOpen(false);
      return () => {
        cancelled = true;
      };
    }
    void hasDismissedPassiveArrearsThisMonth(userId).then((dismissed) => {
      if (cancelled) return;
      if (!dismissed) setArrearsModalOpen(true);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, hasDebts, inArrears, confirmedDebts, monthlyProgress]);

  // Intentionally NOT an early-return here — the callbacks declared below
  // (handleApplyRoundups, handleArrearsSelectDebt, etc.) are `useCallback`
  // hooks that must run on every render to keep a stable hook order. An
  // earlier version returned the loading spinner before those callbacks,
  // which tripped "React has detected a change in the order of Hooks
  // called by DashboardScreen." the first time `loading` flipped to false.
  // We render the loading state just before the JSX return instead.
  const loadingSnapshot = loading || monthsToDebtFree == null || !debtFreeDate;

  // Scroll target + ref so the arrears NextStep CTA can scroll to the
  // DebtHelpSignpost instead of silently no-op'ing. Previously the
  // "openDebtHelp" action was a literal no-op on the dashboard.
  const scrollViewRef = useRef<ScrollView>(null);
  const [debtHelpSignpostY, setDebtHelpSignpostY] = useState<number | null>(
    null
  );
  const scrollToDebtHelp = useCallback(() => {
    const y = debtHelpSignpostY;
    if (y == null || !scrollViewRef.current) return;
    scrollViewRef.current.scrollTo({
      y: Math.max(0, y - 12),
      animated: true,
    });
  }, [debtHelpSignpostY]);

  const showChart =
    hasDebts && baselinePayoff && strategyPayoff && baselinePayoff.timeline.length >= 2;

  const heroHeadline = inArrears
    ? 'Let’s focus on stability first'
    : 'Your modelled debt-free estimate';

  // Applying roundups is a two-step reserve-then-confirm flow owned by
  // RoundupsScreen. From the dashboard promotion we deep-link there so the
  // user sees the reservation + did-you-apply confirmation in one place.
  const handleApplyRoundups = useCallback(() => {
    onOpenRoundups?.();
  }, [onOpenRoundups]);

  const handleNextStepAction = (action: NextStepAction) => {
    switch (action.kind) {
      case 'openStrategy':
        onExploreOptimisation?.();
        return;
      case 'openMonthlyProgress':
        onOpenMonthlyProgress?.();
        return;
      case 'openRoundups':
        onOpenRoundups?.();
        return;
      case 'applyRoundups':
        handleApplyRoundups();
        return;
      case 'openDebtHelp':
        // The signpost is rendered directly below the NextStepCard whenever
        // we're in arrears. This scrolls the signpost into view (or falls
        // back to a navigation to MonthlyProgress where the signpost is
        // always visible at the top) so the CTA is never a silent no-op.
        if (debtHelpSignpostY != null) {
          scrollToDebtHelp();
        } else {
          onOpenMonthlyProgress?.();
        }
        return;
      case 'openMethodology':
        // Methodology is surfaced from Profile for now; no direct dashboard
        // deep-link yet, so no-op until that prop is plumbed through.
        return;
    }
  };

  const handleArrearsSelectDebt = useCallback(
    async (debtId: string) => {
      if (!userId?.trim() || !apiClient) {
        setArrearsModalOpen(false);
        return;
      }
      try {
        const res = await apiClient.updatePortfolioDebt(userId, {
          debtId,
          isInArrears: true,
        });
        if (res.debts && res.dashboard) {
          onPortfolioUpdated?.(res.debts, res.dashboard);
        }
        await Promise.all([
          rememberPassiveArrearsDismissal(userId),
          recordArrearsDeclared(userId),
        ]);
        setArrearsDeclaredAt(Date.now());
      } catch (e) {
        Alert.alert(
          'Could not update',
          e instanceof Error ? e.message : 'Try again later.'
        );
      } finally {
        setArrearsModalOpen(false);
      }
    },
    [apiClient, userId, onPortfolioUpdated]
  );

  const handleArrearsConfirmAll = useCallback(async () => {
    if (!userId?.trim() || !apiClient || confirmedDebts.length === 0) {
      setArrearsModalOpen(false);
      return;
    }
    try {
      let lastResp: {
        debts: CandidateDebt[];
        dashboard: PortfolioDashboardStats;
      } | null = null;
      for (const d of confirmedDebts) {
        lastResp = await apiClient.updatePortfolioDebt(userId, {
          debtId: d.id,
          isInArrears: true,
        });
      }
      if (lastResp) {
        onPortfolioUpdated?.(lastResp.debts, lastResp.dashboard);
      }
      await Promise.all([
        rememberPassiveArrearsDismissal(userId),
        recordArrearsDeclared(userId),
      ]);
      setArrearsDeclaredAt(Date.now());
    } catch (e) {
      Alert.alert(
        'Could not update',
        e instanceof Error ? e.message : 'Try again later.'
      );
    } finally {
      setArrearsModalOpen(false);
    }
  }, [apiClient, userId, confirmedDebts, onPortfolioUpdated]);

  const handleArrearsDismiss = useCallback(async () => {
    if (userId?.trim()) {
      await rememberPassiveArrearsDismissal(userId);
    }
    setArrearsModalOpen(false);
  }, [userId]);

  // Recovery path out of supportive-arrears mode. Without this, confirmed
  // arrears is a one-way door: the only existing off-ramp was hidden on
  // DebtDetailScreen. The CTA walks the user through a brief confirmation
  // (an Alert) so it can't be a slip-of-the-thumb, then flips every
  // arrears-flagged debt back to `isInArrears=false`.
  const handleArrearsRecovered = useCallback(async () => {
    const uid = userId?.trim();
    if (!uid || !apiClient) return;
    const arrearsDebts = confirmedDebts.filter((d) => d.isInArrears === true);
    if (arrearsDebts.length === 0) {
      await clearArrearsDeclaredAt(uid);
      setArrearsDeclaredAt(null);
      return;
    }
    Alert.alert(
      'Things have stabilised?',
      `We'll update your status on ${
        arrearsDebts.length === 1 ? 'this debt' : `${arrearsDebts.length} debts`
      } and switch the dashboard back to your full progress view. You can always mark arrears again from any debt's detail screen.`,
      [
        { text: 'Not yet', style: 'cancel' },
        {
          text: 'Yes, I’m no longer behind',
          style: 'default',
          onPress: () => {
            void (async () => {
              setArrearsRecoveryBusy(true);
              try {
                let lastResp: {
                  debts: CandidateDebt[];
                  dashboard: PortfolioDashboardStats;
                } | null = null;
                for (const d of arrearsDebts) {
                  lastResp = await apiClient.updatePortfolioDebt(uid, {
                    debtId: d.id,
                    isInArrears: false,
                  });
                }
                if (lastResp) {
                  onPortfolioUpdated?.(lastResp.debts, lastResp.dashboard);
                }
                await clearArrearsDeclaredAt(uid);
                setArrearsDeclaredAt(null);
              } catch (e) {
                Alert.alert(
                  'Could not update',
                  e instanceof Error ? e.message : 'Try again later.'
                );
              } finally {
                setArrearsRecoveryBusy(false);
              }
            })();
          },
        },
      ]
    );
  }, [apiClient, userId, confirmedDebts, onPortfolioUpdated]);

  // Keep the recovery-invoker ref pointed at the latest handler so the
  // earlier-declared `handleReminderCta` can trigger it without TDZ.
  arrearsRecoveryInvokerRef.current = handleArrearsRecovered;

  const handleCheckpointAction = useCallback(
    async (
      action: Parameters<
        React.ComponentProps<typeof RefinanceCheckpointCard>['onAction']
      >[0]
    ) => {
      if (!userId?.trim()) return;
      switch (action.kind) {
        case 'toggleChecklist': {
          const current = refinanceCheckpoint?.checklist?.[action.item];
          const updated = await updateRefinanceCheckpoint(
            userId,
            {
              checklist: { [action.item]: !current },
            },
            apiClient ?? null
          );
          if (updated) setRefinanceCheckpoint(updated);
          return;
        }
        case 'dismissCheckpoint':
          await clearRefinanceCheckpoint(userId, apiClient ?? null);
          setRefinanceCheckpoint(null);
          return;
        case 'openStrategy':
          onExploreOptimisation?.();
          return;
        case 'openSmartRefinance':
          // SmartRefinance lives inside the Strategy stack; surfacing the
          // Strategy tab puts the user one tap away from re-entering it.
          onExploreOptimisation?.();
          return;
        case 'recordOutcome': {
          const updated = await updateRefinanceCheckpoint(
            userId,
            {
              outcome: action.outcome,
            },
            apiClient ?? null
          );
          if (updated) {
            // Keep the checkpoint in state even when it becomes dormant — the
            // card hides itself (phaseForCheckpoint → 'dormant'), but we
            // retain the outcome so downstream surfaces (restructure banner
            // suppression, future calibration) can read it.
            setRefinanceCheckpoint(updated);
          }
          return;
        }
      }
    },
    [userId, refinanceCheckpoint, onExploreOptimisation, apiClient]
  );

  const roundupReadyLine =
    roundupSummary && roundupSummary.roundupBalance >= 0.01
      ? `£${roundupSummary.roundupBalance.toFixed(2)} in spare change ready to apply`
      : null;

  const graphHeadline =
    hasDebts && showChart
      ? graphComparisonHeadline(trajectoryStatus, monthsSavedVsBaseline)
      : '';

  const supplementaryInsight = hasDebts
    ? pickSupplementaryInsight({
        trajectoryStatus,
        debtOpportunity,
        monthsSavedVsBaseline,
      })
    : null;

  const showRiskFlow =
    hasDebts &&
    trajectoryStatus === 'unsustainable' &&
    Boolean(onExploreOptimisation);

  const showOpportunityCta =
    hasDebts &&
    !inArrears &&
    trajectoryStatus !== 'unsustainable' &&
    Boolean(onExploreOptimisation) &&
    debtOpportunity != null &&
    opportunityIsMeaningful(debtOpportunity);

  const roundupsThisMonthDisplay =
    !roundups.enabled
      ? 0
      : roundupSummary?.openBankingConnected
        ? Math.round(roundupSummary.currentMonthGrossRoundups * 100) / 100
        : Math.round(roundups.estimatedMonthly);

  const illustrativeExtraTotal =
    roundupsThisMonthDisplay + strategyExtraMonthly;

  if (loadingSnapshot) {
    return (
      <ScreenSafeArea
        tabScreen
        style={{ justifyContent: 'center', alignItems: 'center' }}
      >
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={{ marginTop: 8, color: theme.colors.textSecondary }}>
          Loading your snapshot…
        </Text>
      </ScreenSafeArea>
    );
  }

  return (
    <ScreenSafeArea tabScreen>
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={{
          paddingVertical: theme.spacing.md,
          paddingBottom: theme.spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* First-session acknowledgement — the headline numbers the user
            just saw on the Portfolio Discovery screen, restated once so the
            first dashboard landing feels continuous with onboarding.
            Dismisses on tap and auto-expires after 14 days. */}
        {wowSnapshot && hasDebts ? (
          <Card
            style={{
              marginBottom: theme.spacing.md,
              borderWidth: 1,
              borderColor: theme.colors.tintPrimaryStrong,
              backgroundColor: theme.colors.tintPrimary,
            }}
            accessibilityRole="summary"
            accessibilityLabel="Your plan is saved"
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.primary,
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: 0.5,
                marginBottom: 4,
              }}
            >
              Your plan is saved
            </Text>
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textPrimary,
                fontWeight: '700',
                marginBottom: 4,
              }}
            >
              {wowSnapshot.baselineVeryLong
                ? 'Estimated to take a long time at current payments'
                : `Estimated debt-free around ${new Date(
                    wowSnapshot.debtFreeDateIso
                  ).toLocaleDateString(undefined, {
                    month: 'long',
                    year: 'numeric',
                  })}`}
            </Text>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                marginBottom: theme.spacing.sm,
                lineHeight: 18,
              }}
            >
              This is the estimate you saw during setup
              {wowSnapshot.debtCount > 1
                ? ` across your ${wowSnapshot.debtCount} debts`
                : ''}
              . Your dashboard updates it as your balances change.
            </Text>
            <TouchableOpacity
              onPress={dismissWowSnapshot}
              accessibilityLabel="Dismiss the plan-saved card"
              style={{ alignSelf: 'flex-start', paddingVertical: 4 }}
            >
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.primary,
                  fontWeight: '600',
                }}
              >
                Got it
              </Text>
            </TouchableOpacity>
          </Card>
        ) : null}

        {/* Reminders — opt-in in-app nudges. Shows either the opt-in card
            (until the user has either enabled or dismissed once) or the
            highest-priority due reminder. */}
        {remindersLoaded && hasDebts ? (
          <RemindersCard
            dueReminders={
              remindersEnabled
                ? dueReminders
                : optInDismissed
                  ? undefined
                  : []
            }
            remindersEnabled={remindersEnabled}
            onEnableReminders={handleEnableReminders}
            onDismissOptIn={handleDismissOptIn}
            onSnooze={handleReminderSnooze}
            onDismissReminder={handleReminderDismiss}
            onCta={handleReminderCta}
          />
        ) : null}

        {/* Next step — single prioritised action pinned to top. */}
        {hasDebts && nextStep ? (
          <NextStepCard
            step={nextStep}
            onActionPress={handleNextStepAction}
            onSnooze={(kind) => {
              void handleNextStepSnooze(kind);
            }}
          />
        ) : null}
        {hasDebts && inArrears ? (
          <View
            style={{ marginBottom: theme.spacing.md }}
            onLayout={(e) => {
              setDebtHelpSignpostY(e.nativeEvent.layout.y);
            }}
          >
            <DebtHelpSignpost
              contextNote="You told us you're behind on a payment. Please consider these free UK charities before anything else — they can help you work out a plan with your lender at no cost."
            />
            <TouchableOpacity
              onPress={handleArrearsRecovered}
              disabled={arrearsRecoveryBusy}
              accessibilityRole="button"
              accessibilityLabel="Update status — I am no longer behind"
              style={{
                marginTop: theme.spacing.sm,
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderRadius: theme.radius.button,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
                alignItems: 'center',
                opacity: arrearsRecoveryBusy ? 0.5 : 1,
              }}
            >
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.primary,
                  fontWeight: '700',
                }}
              >
                {arrearsRecoveryBusy
                  ? 'Updating…'
                  : 'Things have stabilised — update my status'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Fix 2 + 9 — Refinance checkpoint: surfaces the in-flight plan,
            the wind-down nudge near promo end, and the retrospective once
            the promo window closes. */}
        {hasDebts && refinanceCheckpoint ? (
          <RefinanceCheckpointCard
            checkpoint={refinanceCheckpoint}
            onAction={(a) => {
              void handleCheckpointAction(a);
            }}
          />
        ) : null}

        {/* Fix 3 — Compact mode: single status surface for passive users.
            Observed-progress banners are surfaced here too so high-signal
            updates ("down £X this month", "roundups moved payoff forward")
            aren't invisible to users who prefer compact mode. */}
        {hasDebts && compactMode ? (
          <Card
            style={{
              marginBottom: theme.spacing.md,
              paddingVertical: theme.spacing.md,
              paddingHorizontal: theme.spacing.md,
              backgroundColor: theme.colors.surfaceMuted,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            {observedBanner ? (
              <View
                style={{
                  marginBottom: theme.spacing.sm,
                  paddingVertical: 8,
                  paddingHorizontal: 10,
                  borderRadius: theme.radius.button,
                  backgroundColor: theme.colors.surface,
                }}
              >
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: '700',
                    color: theme.colors.textPrimary,
                  }}
                >
                  {observedBanner.title}
                </Text>
                {observedBanner.subtitle ? (
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textSecondary,
                      marginTop: 2,
                    }}
                  >
                    {observedBanner.subtitle}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: 0.5,
                marginBottom: 4,
              }}
            >
              Status
            </Text>
            <Text
              style={{
                fontSize: 17,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                marginBottom: 4,
                lineHeight: 24,
              }}
            >
              {inArrears
                ? 'Paused while you stabilise'
                : `Debt-free by ~${debtFreeDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`}
            </Text>
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textSecondary,
                lineHeight: 22,
                marginBottom: theme.spacing.sm,
              }}
            >
              {inArrears
                ? 'Get free advice first, then we’ll help you plan from a stable base.'
                : 'Your next step is above. Everything else is tucked away so it stays calm.'}
            </Text>
            <TouchableOpacity
              onPress={() => setCompactModePersisted(false)}
              accessibilityRole="button"
              accessibilityLabel="Show the full dashboard"
              style={{ alignSelf: 'flex-start' }}
            >
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.primary,
                  fontWeight: '700',
                }}
              >
                See full picture
              </Text>
            </TouchableOpacity>
          </Card>
        ) : null}

        {/* The remaining dashboard sections are hidden in compact mode. */}
        {compactMode ? null : null}

        {/* Section 1 — Hero */}
        {hasDebts && !compactMode ? (
          <View style={{ marginBottom: theme.spacing.lg }}>
            <Text
              style={{
                fontSize: 15,
                fontWeight: '600',
                color: theme.colors.textSecondary,
                marginBottom: theme.spacing.xs,
              }}
            >
              {heroHeadline}
            </Text>
            {inArrears ? (
              <Text
                style={{
                  ...theme.typography.body,
                  color: theme.colors.textSecondary,
                  lineHeight: 22,
                }}
              >
                While you’re behind on a payment, Settle won’t show a projected
                debt-free date or suggest new credit products. Get free advice
                first, then we’ll help you plan from a stable base.
              </Text>
            ) : (
              <>
                <Text
                  style={{
                    ...theme.typography.headingLarge,
                    color: theme.colors.textPrimary,
                    marginBottom: 6,
                  }}
                >
                  {debtFreeDate.toLocaleDateString(undefined, {
                    month: 'long',
                    year: 'numeric',
                  })}
                </Text>
                <Text
                  style={{
                    ...theme.typography.body,
                    color: theme.colors.textSecondary,
                  }}
                >
                  Based on your current approach — illustrative model, not a promise.
                </Text>
              </>
            )}
          </View>
        ) : compactMode ? null : (
          <View style={{ marginBottom: theme.spacing.lg }}>
            <EmptyState
              icon="clipboard-outline"
              title="Add your first debt to see your trajectory"
              body="We’ll model a debt-free date, show where extra payments help most, and flag free UK debt help if things get tight. Takes a couple of minutes."
              actionLabel="Add a debt"
              onActionPress={() =>
                (onAddDebt ?? onExploreOptimisation)?.()
              }
            />
          </View>
        )}

        {/* Section 2 — Graph (primary visual + plain-language story).
            Suppressed for users in arrears: a projected timeline is the wrong
            signal while the priority is stabilising with free debt advice. */}
        {!compactMode && showChart && !inArrears ? (
          <Card
            style={{
              marginBottom: theme.spacing.lg,
              paddingVertical: theme.spacing.md,
              paddingHorizontal: theme.spacing.sm,
              ...theme.shadow.card,
            }}
          >
            <Text
              style={{
                fontSize: 17,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                textAlign: 'center',
                lineHeight: 24,
                marginBottom: theme.spacing.md,
              }}
            >
              {graphHeadline}
            </Text>
            <RepaymentTimelineChart
              mode="compare"
              baselineTimeline={baselinePayoff.timeline}
              strategyTimeline={strategyPayoff.timeline}
              strategyExtraMonthly={totalExtraTowardDebt}
              compact
              monthsFaster={monthsSavedVsBaseline}
              baselineVeryLong={baselinePayoff.veryLongRepaymentPeriod === true}
            />
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                textAlign: 'center',
                marginTop: theme.spacing.sm,
              }}
            >
              Solid line: your approach · Dashed: minimum payments only
            </Text>
          </Card>
        ) : null}

        {/* Section 3 — Your current approach (strategy) */}
        {hasDebts && !compactMode ? (
          <Card
            style={{
              marginBottom: theme.spacing.lg,
              paddingVertical: theme.spacing.md,
              paddingHorizontal: theme.spacing.md,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginBottom: theme.spacing.sm,
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                  marginRight: 6,
                }}
              >
                Your current approach
              </Text>
              {/* Fix 4 — plain-language explainer for avalanche/snowball */}
              <TermTooltip
                term={strategyGoal === 'reduce_payments' ? 'snowball' : 'avalanche'}
              />
            </View>
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textSecondary,
                lineHeight: 22,
                marginBottom: 6,
              }}
            >
              {prioritisationLabel(strategyGoal)}
            </Text>
            {strategyModelingNotes.length > 0 ? (
              <View
                style={{
                  marginTop: theme.spacing.sm,
                  padding: theme.spacing.sm,
                  borderRadius: theme.radius.button,
                  backgroundColor: theme.colors.surfaceMuted,
                }}
              >
                <Text
                  style={{
                    ...theme.typography.caption,
                    fontWeight: '700',
                    color: theme.colors.textSecondary,
                    marginBottom: 6,
                  }}
                >
                  Your payoff model uses
                </Text>
                {strategyModelingNotes.map((line, i) => (
                  <Text
                    key={`${i}-${line.slice(0, 48)}`}
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textSecondary,
                      lineHeight: 20,
                      marginBottom: 4,
                    }}
                  >
                    • {line}
                  </Text>
                ))}
              </View>
            ) : null}
            {roundupReadyLine ? (
              <Text
                style={{
                  ...theme.typography.body,
                  color: theme.colors.textPrimary,
                  lineHeight: 22,
                  marginTop: 6,
                  fontWeight: '600',
                }}
              >
                {roundupReadyLine}
              </Text>
            ) : null}

            {reasoning.length > 0 ? (
              <View style={{ marginTop: theme.spacing.sm }}>
                <Pressable
                  onPress={() => setReasoningOpen((o) => !o)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: reasoningOpen }}
                  accessibilityLabel={
                    reasoningOpen
                      ? 'Hide reasoning for this approach'
                      : 'Show reasoning for this approach'
                  }
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingVertical: 8,
                  }}
                >
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.primary,
                      fontWeight: '700',
                      marginRight: 6,
                    }}
                  >
                    {reasoningOpen
                      ? 'Hide why this approach'
                      : 'Why this approach?'}
                  </Text>
                  <Ionicons
                    name={reasoningOpen ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={theme.colors.primary}
                  />
                </Pressable>
                {reasoningOpen ? (
                  <View
                    style={{
                      marginTop: 4,
                      paddingTop: theme.spacing.sm,
                      borderTopWidth: 1,
                      borderTopColor: theme.colors.border,
                    }}
                  >
                    {reasoning.map((r) => (
                      <View
                        key={r.headline}
                        style={{ marginBottom: theme.spacing.sm }}
                      >
                        <Text
                          style={{
                            ...theme.typography.caption,
                            fontWeight: '700',
                            color: theme.colors.textPrimary,
                            marginBottom: 2,
                          }}
                        >
                          {r.headline}
                        </Text>
                        <Text
                          style={{
                            ...theme.typography.body,
                            color: theme.colors.textSecondary,
                            lineHeight: 22,
                          }}
                        >
                          {r.body}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </Card>
        ) : null}

        {/* Extra payments — recurring extra (Strategy) + roundups only for v1 */}
        {hasDebts && !compactMode ? (
          <Card
            style={{
              marginBottom: theme.spacing.lg,
              paddingVertical: theme.spacing.md,
              paddingHorizontal: theme.spacing.md,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surfaceMuted,
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                marginBottom: theme.spacing.sm,
              }}
            >
              Extra payments
            </Text>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                marginBottom: theme.spacing.md,
                lineHeight: 18,
              }}
            >
              {publicDemo
                ? 'Your plan uses the recurring extra amount set on Strategy. Totals below are illustrative.'
                : 'Your plan uses recurring extra (Strategy) plus roundups. Totals below are illustrative.'}
            </Text>

            <Text
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: theme.colors.textSecondary,
                marginBottom: 8,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              Your planned extra
            </Text>

            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 8,
              }}
            >
              <Text style={{ color: theme.colors.textSecondary, flex: 1, paddingRight: 8 }}>
                Recurring extra payments
              </Text>
              <Text style={{ fontWeight: '600', color: theme.colors.textPrimary }}>
                £{strategyExtraMonthly}
              </Text>
            </View>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                marginTop: -4,
                marginBottom: 10,
                lineHeight: 17,
              }}
            >
              Primary planned extra beyond minimums — set on Strategy.
            </Text>

            {!publicDemo ? <View style={{ marginBottom: theme.spacing.md }}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  marginBottom: 4,
                }}
              >
                <Text style={{ color: theme.colors.textSecondary }}>Roundups</Text>
                <Text
                  style={{ fontWeight: '600', color: theme.colors.textPrimary }}
                >
                  £{roundupsThisMonthDisplay}
                </Text>
              </View>
              {!roundups.enabled ? (
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    lineHeight: 17,
                  }}
                >
                  Turn on roundups from Debts to automate spare change.
                </Text>
              ) : !roundupSummary?.openBankingConnected ? (
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    lineHeight: 17,
                  }}
                >
                  Rolling estimate until your bank is linked.
                </Text>
              ) : (
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    lineHeight: 17,
                  }}
                >
                  Automated spare change toward debt.
                </Text>
              )}
            </View> : null}

            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingTop: theme.spacing.sm,
                marginTop: theme.spacing.xs,
                borderTopWidth: 1,
                borderTopColor: theme.colors.border,
              }}
            >
              <Text style={{ fontWeight: '700', color: theme.colors.textPrimary }}>
                Total extra (illustrative)
              </Text>
              <Text style={{ fontWeight: '700', color: theme.colors.textPrimary }}>
                £{Math.round(illustrativeExtraTotal)}
              </Text>
            </View>

            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                marginTop: 8,
                lineHeight: 18,
              }}
            >
              Payoff chart and debt-free estimate use £
              {Math.round(totalExtraTowardDebt)}/mo
              {publicDemo ? ' in recurring extra payments.' : ': recurring extra plus roundups.'}
            </Text>

            <View style={{ marginTop: theme.spacing.md }}>
              {onExploreOptimisation ? (
                <TouchableOpacity
                  onPress={onExploreOptimisation}
                  accessibilityRole="button"
                  accessibilityLabel="Open Strategy to pay more each month toward debt"
                  style={{
                    paddingVertical: 12,
                    paddingHorizontal: theme.spacing.md,
                    borderRadius: theme.radius.button,
                    backgroundColor: theme.colors.primary,
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: theme.colors.onPrimary,
                      fontWeight: '600',
                      fontSize: 15,
                    }}
                  >
                    Pay more each month
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </Card>
        ) : null}

        {/*
         * Restructure trigger banner — normally hidden in compact mode, but
         * the highest-priority trigger (`zero_pct_expiry`) is a time-bound
         * signal where silence is harmful: once the promo window closes, the
         * user is paying a materially higher APR and the window to transfer
         * or overpay has already shrunk. Compact mode MUST NOT hide it.
         */}
        {hasDebts &&
        restructureBanner &&
        onExploreOptimisation &&
        // Downstream outcome handling: if the user previously recorded
        // `'worse'` on a Smart Refinance retrospective, suppress further
        // product re-promotion for one year. `zero_pct_expiry` is a
        // time-bound safety signal (APR will change) so we keep it visible
        // regardless — the others all nudge toward partner products the
        // user already rejected.
        (restructureBanner.id === 'zero_pct_expiry' ||
          !shouldSuppressRefinancePromotion(refinanceCheckpoint)) &&
        (!compactMode || restructureBanner.id === 'zero_pct_expiry') ? (
          <Card
            style={{
              marginBottom: theme.spacing.lg,
              paddingVertical: theme.spacing.md,
              paddingHorizontal: theme.spacing.md,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface,
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                marginBottom: theme.spacing.xs,
              }}
            >
              {restructureBanner.headline}
            </Text>
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textSecondary,
                lineHeight: 22,
                marginBottom: theme.spacing.md,
              }}
            >
              {restructureBanner.body}
            </Text>
            <TouchableOpacity
              onPress={() => {
                onRestructureCta();
                onExploreOptimisation();
              }}
              accessibilityRole="button"
              accessibilityLabel={RESTRUCTURE_TRIGGER_CTA_LABEL}
              style={{
                paddingVertical: 12,
                paddingHorizontal: theme.spacing.md,
                borderRadius: theme.radius.button,
                backgroundColor: theme.colors.primary,
                alignItems: 'center',
                marginBottom: theme.spacing.sm,
              }}
            >
              <Text
                style={{
                  color: theme.colors.onPrimary,
                  fontWeight: '600',
                  fontSize: 15,
                }}
              >
                {RESTRUCTURE_TRIGGER_CTA_LABEL}
              </Text>
            </TouchableOpacity>
            {RESTRUCTURE_V1_DISCLAIMERS.map((line) => (
              <Text
                key={line}
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textMuted,
                  marginTop: 4,
                  lineHeight: 18,
                }}
              >
                {line}
              </Text>
            ))}
            {/* Commission disclosure at point of product selection — not only
                in Profile. The restructure CTA above routes users toward
                partner products, so they must see how the business is paid
                here, next to the decision. */}
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                marginTop: theme.spacing.xs,
                lineHeight: 18,
                fontStyle: 'italic',
              }}
            >
              {COMMISSION_DISCLOSURE_SHORT}
            </Text>
          </Card>
        ) : null}

        {/* Section 4 — Monthly progress summary (primary) */}
        {hasDebts && !compactMode ? (
          <Card
            style={{
              marginBottom: theme.spacing.lg,
              paddingVertical: theme.spacing.md,
              paddingHorizontal: theme.spacing.md,
              backgroundColor: theme.colors.tintPrimary,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                marginBottom: theme.spacing.sm,
              }}
            >
              Monthly progress summary
            </Text>

            {observedBanner ? (
              <View
                style={{
                  marginBottom: theme.spacing.sm,
                  paddingVertical: 10,
                  paddingHorizontal: 10,
                  paddingRight: 32,
                  borderRadius: theme.radius.button,
                  backgroundColor: theme.colors.surface,
                }}
              >
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: '600',
                    color: theme.colors.textPrimary,
                  }}
                >
                  {observedBanner.title}
                </Text>
                {observedBanner.subtitle ? (
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textSecondary,
                      marginTop: 4,
                    }}
                  >
                    {observedBanner.subtitle}
                  </Text>
                ) : null}
                <Pressable
                  onPress={() => {
                    void persistDismissedObservedBannerKey(observedBanner.key);
                    setObservedBanner(null);
                  }}
                  accessibilityLabel="Dismiss"
                  style={{ position: 'absolute', top: 4, right: 4, padding: 6 }}
                >
                  <Ionicons
                    name="close"
                    size={18}
                    color={theme.colors.textMuted}
                  />
                </Pressable>
              </View>
            ) : null}

            {!monthlyProgress?.available ||
            !hasDashboardProgressData(monthlyProgress) ? (
              <Text
                style={{
                  ...theme.typography.body,
                  color: theme.colors.textSecondary,
                  lineHeight: 22,
                }}
              >
                {`We'll track your payments and show your progress here.`}
              </Text>
            ) : (
              <>
                {monthlyProgressSummaryLines(monthlyProgress).map((line, i) => (
                  <Text
                    key={i}
                    style={{
                      ...theme.typography.body,
                      color: theme.colors.textPrimary,
                      lineHeight: 22,
                      marginBottom: 8,
                    }}
                  >
                    {line}
                  </Text>
                ))}
              </>
            )}

            {onOpenMonthlyProgress ? (
              <Pressable
                onPress={onOpenMonthlyProgress}
                style={{ marginTop: theme.spacing.sm }}
              >
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: '600',
                    color: theme.colors.primary,
                  }}
                >
                  Open full monthly summary
                </Text>
              </Pressable>
            ) : null}
          </Card>
        ) : null}

        {/* Section 5 — Insight + risk / opportunity action */}
        {/* Structured risk flow: one calm block, insight → implication → CTA */}
        {showRiskFlow && !compactMode ? (
          <Card
            style={{
              marginBottom: theme.spacing.lg,
              paddingVertical: theme.spacing.md,
              paddingHorizontal: theme.spacing.md,
              backgroundColor: theme.colors.surfaceMuted,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text
              style={{
                fontSize: 17,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                lineHeight: 24,
                marginBottom: 10,
              }}
            >
              Minimum payments may not reduce your debt
            </Text>
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textSecondary,
                lineHeight: 22,
                marginBottom: theme.spacing.md,
              }}
            >
              At this pace, your balance could grow
            </Text>
            <TouchableOpacity
              onPress={onExploreOptimisation}
              accessibilityRole="button"
              accessibilityLabel="See ways to reduce your interest on Strategy tab"
              style={{
                paddingVertical: 14,
                paddingHorizontal: theme.spacing.md,
                borderRadius: theme.radius.button,
                backgroundColor: theme.colors.primary,
                alignItems: 'center',
              }}
            >
              <Text
                style={{
                  color: theme.colors.onPrimary,
                  fontWeight: '600',
                  fontSize: 16,
                }}
              >
                See ways to reduce your interest
              </Text>
            </TouchableOpacity>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                textAlign: 'center',
                marginTop: 10,
              }}
            >
              Illustrative model — not advice.
            </Text>
          </Card>
        ) : null}

        {/* Extra takeaway only when it does not repeat the graph headline */}
        {supplementaryInsight && !compactMode ? (
          <Card
            style={{
              marginBottom: theme.spacing.lg,
              paddingVertical: theme.spacing.md,
              paddingHorizontal: theme.spacing.md,
              backgroundColor: theme.colors.surfaceMuted,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text
              style={{
                fontSize: 17,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                lineHeight: 24,
              }}
            >
              {supplementaryInsight}
            </Text>
          </Card>
        ) : null}

        {/* Opportunity CTA only after any supplementary context */}
        {showOpportunityCta && !compactMode ? (
          <View style={{ marginBottom: theme.spacing.lg }}>
            <TouchableOpacity
              onPress={onExploreOptimisation}
              accessibilityRole="button"
              accessibilityLabel="Explore options on Strategy tab"
              style={{
                paddingVertical: 14,
                paddingHorizontal: theme.spacing.md,
                borderRadius: theme.radius.button,
                backgroundColor: theme.colors.primary,
                alignItems: 'center',
              }}
            >
              <Text
                style={{
                  color: theme.colors.onPrimary,
                  fontWeight: '600',
                  fontSize: 16,
                }}
              >
                Explore options
              </Text>
            </TouchableOpacity>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                textAlign: 'center',
                marginTop: 8,
              }}
            >
              Illustrative comparison — not advice.
            </Text>
          </View>
        ) : null}

        {/* Section 6 — Debt details (collapsed by default) */}
        {hasDebts && !compactMode ? (
          <Card
            style={{
              marginBottom: theme.spacing.md,
              overflow: 'hidden',
            }}
          >
            <Pressable
              onPress={() => setDetailsOpen((o) => !o)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: theme.spacing.md,
                paddingHorizontal: theme.spacing.md,
              }}
              accessibilityRole="button"
              accessibilityLabel={
                detailsOpen ? 'Hide details' : 'View details'
              }
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: '600',
                  color: theme.colors.textPrimary,
                }}
              >
                View details
              </Text>
              <Ionicons
                name={detailsOpen ? 'chevron-up' : 'chevron-down'}
                size={22}
                color={theme.colors.textMuted}
              />
            </Pressable>

            {detailsOpen ? (
              <View
                style={{
                  paddingHorizontal: theme.spacing.md,
                  paddingBottom: theme.spacing.md,
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.border,
                }}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '600',
                    color: theme.colors.textSecondary,
                    marginTop: theme.spacing.sm,
                    marginBottom: theme.spacing.sm,
                  }}
                >
                  Your debts
                </Text>
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    marginBottom: theme.spacing.sm,
                  }}
                >
                  {onOpenDebt
                    ? 'Tap a debt to edit. Balances can sync from your bank.'
                    : 'Balances can sync from your bank.'}
                </Text>
                {confirmedDebts.map((d) => {
                  const apr = effectiveAprForDebt(d, aprAsOf).toFixed(1);
                  const body = (
                    <>
                      <Text
                        style={{
                          fontWeight: '700',
                          fontSize: 16,
                          color: theme.colors.textPrimary,
                          marginBottom: 4,
                        }}
                      >
                        {debtCardTitle(d)}
                      </Text>
                      <Text
                        style={{
                          color: theme.colors.textSecondary,
                          fontSize: 14,
                        }}
                      >
                        Balance £{d.balance.toFixed(0)} · {apr}% APR · Min £
                        {d.minimumPayment.toFixed(0)}/mo
                      </Text>
                    </>
                  );
                  return (
                    <Card
                      key={d.id}
                      style={{
                        marginBottom: theme.spacing.sm,
                        paddingVertical: theme.spacing.md,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                      }}
                    >
                      {onOpenDebt ? (
                        <TouchableOpacity
                          onPress={() => onOpenDebt(d)}
                          activeOpacity={0.7}
                        >
                          {body}
                        </TouchableOpacity>
                      ) : (
                        <View>{body}</View>
                      )}
                    </Card>
                  );
                })}
              </View>
            ) : null}
          </Card>
        ) : null}

        {hasDebts && compactMode === false ? (
          <TouchableOpacity
            onPress={() => setCompactModePersisted(true)}
            accessibilityRole="button"
            accessibilityLabel="Switch to a simpler dashboard"
            style={{
              alignSelf: 'center',
              paddingVertical: 10,
              paddingHorizontal: 14,
              marginTop: theme.spacing.xs,
            }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.primary,
                fontWeight: '700',
              }}
            >
              Show me a simpler dashboard
            </Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      <ArrearsDetectionModal
        visible={arrearsModalOpen}
        debts={confirmedDebts}
        onSelectDebt={(debtId) => {
          void handleArrearsSelectDebt(debtId);
        }}
        onConfirmAll={() => {
          void handleArrearsConfirmAll();
        }}
        onDismiss={() => {
          void handleArrearsDismiss();
        }}
      />
    </ScreenSafeArea>
  );
};
