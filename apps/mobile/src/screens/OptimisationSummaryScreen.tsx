import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useStrategyExtraMonthly } from '../hooks/useStrategyExtraMonthly';
import { useRoundupData } from '../hooks/useRoundupData';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from 'react-native';
import DateTimePicker from '../ui/StrategyDatePicker';
import {
  buildStrategyOutput,
  computeMultiScenarioStrategyWithAudit,
  deriveSavingsRange,
  detectPrimaryDebtOpportunity,
  hasAnyArrears,
  type AuditRecord,
  type CandidateDebt,
  type DebtPortfolio,
  type Opportunity,
  type MultiScenarioCard,
  type PortfolioDashboardStats,
  type StrategyGoal,
} from '@debtwise/core';
import { TermTooltip } from '../ui/TermTooltip';
import { SavingsRangeStrip } from '../components/SavingsRangeStrip';
import { theme } from '../ui/theme';
import { ScreenSafeArea } from '../ui/ScreenSafeArea';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { useStrategyGoal } from '../hooks/useStrategyGoal';
import { ScenarioDecisionVisual } from '../components/ScenarioDecisionVisual';
import { CONFIDENCE_RUBRIC } from '../copy/productPositioning';
import { DebtHelpSignpost } from '../components/DebtHelpSignpost';
import type { StrategyStackParamList } from '../navigation/strategyNavigation.types';
import { PrimaryButton } from '../ui/PrimaryButton';
import { saveStrategyAudit } from '../utils/strategyAuditStore';
import { CreditCardBalanceKindPrompt } from '../components/CreditCardBalanceKindPrompt';
import { ScenarioComparisonTable } from '../components/ScenarioComparisonTable';
import { StrategyRecalcFeedback } from '../components/StrategyRecalcFeedback';
import { useStrategyRecalcController } from '../hooks/useStrategyRecalcController';
import { easeOutCubic, lerpNumber } from '../utils/timelineLerp';

type ScenarioId =
  | 'baseline'
  | 'overpayment'
  | 'roundups'
  | 'combined'
  | 'balance_transfer'
  | 'cash_transfer'
  | 'consolidation'
  | 'refinance';

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

type Props = {
  confirmedDebts: CandidateDebt[];
  userId: string | null;
  apiClient: import('@debtwise/core').MobileApiClient | null;
  onPortfolioUpdated?: (
    debts: CandidateDebt[],
    dashboard: PortfolioDashboardStats
  ) => void | Promise<void>;
};

/**
 * Scenario labels use the **action taxonomy**: every label is a verb phrase
 * describing a concrete action the user could take. These are deliberately
 * kept disjoint from *strategy* (avalanche / snowball), which describes
 * *how* extra money is allocated within any of these actions. The panel
 * review flagged that mixing the two taxonomies made users think e.g.
 * "avalanche" was a product like "combine into one loan" — which it isn’t.
 */
function scenarioDisplayLabel(id: ScenarioId): string {
  if (id === 'baseline') return 'Current plan';
  if (id === 'roundups') return 'Apply your roundups';
  if (id === 'overpayment') return 'Add monthly overpayment';
  if (id === 'combined') return 'Apply roundups + overpay';
  if (id === 'balance_transfer') return 'Move a card to 0% (model)';
  if (id === 'cash_transfer') return 'Use a cash transfer offer (model)';
  if (id === 'consolidation') return 'Combine debts into one loan (model)';
  if (id === 'refinance') return 'Refinance to a lower rate (model)';
  return 'Option';
}

function opportunityTitleAndBody(args: {
  riskEventMessage: string | null;
  opp: Opportunity | null;
}): { title: string; body: string; followUp?: string } | null {
  const { riskEventMessage, opp } = args;

  if (riskEventMessage) {
    return {
      title: 'You may need to act soon',
      body: riskEventMessage,
      followUp:
        'A balance transfer could help avoid interest — subject to eligibility and credit checks.',
    };
  }

  if (opp && (opp.interestSaved >= 300 || opp.monthsSaved >= 6)) {
    const pounds = Math.round(Math.max(0, opp.interestSaved));
    const months = Math.round(Math.max(0, opp.monthsSaved));
    return {
      title: 'Your model suggests room to reduce interest',
      body:
        opp.interestSaved >= 300
          ? `In this model, restructuring could save about £${pounds} versus paying minimums — if you qualify and stick to the plan.`
          : `In this model, restructuring could finish about ${months} months sooner versus paying minimums — if you qualify and stick to the plan.`,
      followUp:
        opp.type === 'balance_transfer'
          ? 'A balance transfer is one option to explore — subject to a credit check and the issuer’s limit.'
          : opp.type === 'consolidation_loan'
            ? 'A consolidation loan is one option to explore — subject to a credit check and the lender’s terms.'
            : 'A lower interest rate could make a meaningful difference — subject to eligibility.',
    };
  }

  return null;
}

/** Route the opportunity CTA to the screen that matches the opportunity type. */
function opportunityCtaTarget(
  opp: Opportunity | null,
  riskEventMessage: string | null
): { label: string; screen: 'SmartRefinance' | 'ConsolidationExplore' } {
  if (riskEventMessage || opp?.type === 'balance_transfer') {
    return { label: 'Open the refinance coach', screen: 'SmartRefinance' };
  }
  return { label: 'Explore consolidation options', screen: 'ConsolidationExplore' };
}

function mapToPortfolioDebts(debts: CandidateDebt[]): DebtPortfolio['debts'] {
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
    creditCardBalanceKind: d.creditCardBalanceKind,
  }));
}

function payoffLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

type ScenarioMetricLerpSnap = {
  monthsToPayoff: number;
  totalInterest: number;
  monthlyPayment: number | null;
  timeSavedMonths: number;
  interestSaved: number;
};

function captureScenarioMetricSnaps(scenarios: {
  baseline: MultiScenarioCard;
  scenarios: MultiScenarioCard[];
}): Record<string, ScenarioMetricLerpSnap> {
  const snap = (c: MultiScenarioCard): ScenarioMetricLerpSnap => ({
    monthsToPayoff: c.metrics.monthsToPayoff,
    totalInterest: c.metrics.totalInterest,
    monthlyPayment: c.metrics.monthlyPayment ?? null,
    timeSavedMonths: c.metrics.timeSavedMonths,
    interestSaved: c.metrics.interestSaved,
  });
  const out: Record<string, ScenarioMetricLerpSnap> = {
    [scenarios.baseline.id]: snap(scenarios.baseline),
  };
  for (const c of scenarios.scenarios) {
    out[c.id] = snap(c);
  }
  return out;
}

function formatInterestDelta(saved: number): string {
  if (saved > 0.5) return `About £${Math.round(saved)} less interest than baseline`;
  if (saved < -0.5)
    return `About £${Math.round(Math.abs(saved))} more interest than baseline`;
  return 'Similar interest to baseline';
}

function formatTimeDelta(monthsSaved: number): string {
  if (monthsSaved >= 1)
    return `${monthsSaved} month${monthsSaved === 1 ? '' : 's'} sooner than baseline`;
  if (monthsSaved <= -1)
    return `${Math.abs(monthsSaved)} month${monthsSaved === -1 ? '' : 's'} longer than baseline`;
  return 'Similar payoff timing to baseline';
}

function StepperRow(props: {
  label: string;
  valueText: string;
  hint?: string;
  onDec: () => void;
  onInc: () => void;
  decDisabled?: boolean;
  incDisabled?: boolean;
}) {
  return (
    <View style={{ marginBottom: theme.spacing.md }}>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textSecondary,
          marginBottom: 4,
        }}
      >
        {props.label}
      </Text>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Pressable
          onPress={props.onDec}
          disabled={props.decDisabled}
          style={{
            paddingVertical: 10,
            paddingHorizontal: 16,
            borderRadius: theme.radius.button,
            backgroundColor: props.decDisabled
              ? theme.colors.surfaceMuted
              : theme.colors.tintPrimary,
            opacity: props.decDisabled ? 0.45 : 1,
          }}
        >
          <Text style={{ fontSize: 18, fontWeight: '600' }}>−</Text>
        </Pressable>
        <Text
          style={{
            ...theme.typography.body,
            fontWeight: '600',
            color: theme.colors.textPrimary,
          }}
        >
          {props.valueText}
        </Text>
        <Pressable
          onPress={props.onInc}
          disabled={props.incDisabled}
          style={{
            paddingVertical: 10,
            paddingHorizontal: 16,
            borderRadius: theme.radius.button,
            backgroundColor: props.incDisabled
              ? theme.colors.surfaceMuted
              : theme.colors.tintPrimary,
            opacity: props.incDisabled ? 0.45 : 1,
          }}
        >
          <Text style={{ fontSize: 18, fontWeight: '600' }}>+</Text>
        </Pressable>
      </View>
      {props.hint ? (
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginTop: 4,
          }}
        >
          {props.hint}
        </Text>
      ) : null}
    </View>
  );
}

function ScenarioResultCard({
  model,
  displayTitle,
  isBaseline,
  emphasized,
  selected,
  onPress,
  compact,
  onWhy,
  onConfidenceInfo,
  morphStyle,
  morphNumeric,
}: {
  model: Pick<
    MultiScenarioCard,
    | 'id'
    | 'title'
    | 'metrics'
    | 'explanation'
    | 'confidenceLevel'
    | 'explanationFactors'
  >;
  displayTitle?: string;
  isBaseline?: boolean;
  emphasized?: boolean;
  selected?: boolean;
  onPress?: () => void;
  compact?: boolean;
  onWhy?: () => void;
  onConfidenceInfo?: () => void;
  /** Opacity / scale while strategy values morph */
  morphStyle?: { opacity: number; transform: { scale: number }[] };
  /** Count-style lerp for headline numbers (~380ms, ease-out inside lerpNumber) */
  morphNumeric?: {
    blendT: number;
    from: ScenarioMetricLerpSnap | null;
  };
}) {
  const m = model.metrics;
  const blendT = morphNumeric?.blendT ?? 1;
  const from = morphNumeric?.from ?? null;
  const canLerp = from != null && blendT < 1;
  const mo = canLerp
    ? Math.round(lerpNumber(from.monthsToPayoff, m.monthsToPayoff, blendT))
    : m.monthsToPayoff;
  const totalInt = canLerp
    ? lerpNumber(from.totalInterest, m.totalInterest, blendT)
    : m.totalInterest;
  const monthlyP =
    m.monthlyPayment != null &&
    canLerp &&
    from.monthlyPayment != null
      ? lerpNumber(from.monthlyPayment, m.monthlyPayment, blendT)
      : m.monthlyPayment;
  const timeSaved = canLerp
    ? Math.round(lerpNumber(from.timeSavedMonths, m.timeSavedMonths, blendT))
    : m.timeSavedMonths;
  const interestSavedL = canLerp
    ? lerpNumber(from.interestSaved, m.interestSaved, blendT)
    : m.interestSaved;
  const title = displayTitle ?? model.title;
  const content = (
    <>
      {!isBaseline || compact ? (
        <Text
          style={{
            fontSize: 15,
            fontWeight: '700',
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.sm,
          }}
        >
          {title}
        </Text>
      ) : null}
      <Text style={{ ...theme.typography.body, color: theme.colors.textPrimary }}>
        Debt-free:{' '}
        <Text style={{ fontWeight: '600' }}>{payoffLabel(m.payoffDate)}</Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
          }}
        >
          {' '}
          ({mo} mo)
        </Text>
      </Text>
      {!compact && monthlyP != null ? (
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            marginTop: 4,
          }}
        >
          Typical monthly outflow (model): ~£{monthlyP.toFixed(0)}/mo
        </Text>
      ) : null}
      {!isBaseline ? (
        <>
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textSecondary,
              marginTop: theme.spacing.sm,
            }}
          >
            {formatTimeDelta(timeSaved)}
          </Text>
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textSecondary,
            }}
          >
            {formatInterestDelta(interestSavedL)}
          </Text>
        </>
      ) : null}
      {!isBaseline ? (
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            marginTop: theme.spacing.sm,
            lineHeight: 20,
          }}
          numberOfLines={2}
        >
          {model.explanation}
        </Text>
      ) : null}
      {!isBaseline ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
          <Text
            style={{
              ...theme.typography.caption,
              color:
                model.confidenceLevel === 'high'
                  ? theme.colors.primary
                  : model.confidenceLevel === 'medium'
                    ? theme.colors.textSecondary
                    : theme.colors.textMuted,
              fontWeight: '600',
            }}
          >
            {model.confidenceLevel === 'high'
              ? 'High confidence'
              : model.confidenceLevel === 'medium'
                ? 'Medium confidence'
                : 'Low confidence'}
          </Text>
          <Pressable
            onPress={onConfidenceInfo}
            accessibilityRole="button"
            accessibilityLabel="What does confidence mean?"
            hitSlop={8}
            style={{ marginLeft: 6 }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                textDecorationLine: 'underline',
              }}
            >
              What’s this?
            </Text>
          </Pressable>
        </View>
      ) : null}
      {!isBaseline && onWhy ? (
        <Pressable onPress={onWhy} style={{ marginTop: theme.spacing.sm }}>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.primary,
              fontWeight: '600',
            }}
          >
            Why am I seeing this?
          </Text>
        </Pressable>
      ) : null}
      {!compact ? (
        <>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textMuted,
              marginTop: theme.spacing.sm,
              lineHeight: 20,
            }}
          >
            Total interest + fees (model): £{totalInt.toFixed(2)}
            {m.transferFeesTotal != null && m.transferFeesTotal > 0.5
              ? ` (incl. ~£${m.transferFeesTotal.toFixed(0)} transfer fees)`
              : ''}
          </Text>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
              marginTop: theme.spacing.sm,
              lineHeight: 20,
            }}
          >
            This is an illustrative estimate — use it to compare options, not as advice.
          </Text>
        </>
      ) : null}
    </>
  );
  const inner = morphStyle ? <View style={morphStyle}>{content}</View> : content;
  const cardStyle = {
    marginBottom: theme.spacing.md,
    borderWidth: isBaseline || emphasized || selected ? 2 : 1,
    borderColor:
      selected
        ? theme.colors.primary
        : isBaseline || emphasized
          ? theme.colors.primary
          : theme.colors.border,
    backgroundColor: selected ? theme.colors.tintPrimary : undefined,
  };
  if (onPress) {
    return (
      <Pressable onPress={onPress}>
        <Card style={cardStyle}>{inner}</Card>
      </Pressable>
    );
  }
  return <Card style={cardStyle}>{inner}</Card>;
}

function GoalToggle(props: {
  goal: StrategyGoal;
  onSelect: (g: StrategyGoal) => void;
}) {
  const { goal, onSelect } = props;
  const chip = (g: StrategyGoal, label: string) => {
    const selected = goal === g;
    return (
      <Pressable
        key={g}
        onPress={() => onSelect(g)}
        style={{
          flex: 1,
          paddingVertical: theme.spacing.sm,
          paddingHorizontal: theme.spacing.sm,
          borderRadius: theme.radius.button,
          borderWidth: 2,
          borderColor: selected ? theme.colors.primary : theme.colors.border,
          backgroundColor: selected
            ? theme.colors.tintPrimary
            : theme.colors.surface,
          marginRight: g === 'reduce_time' ? theme.spacing.sm : 0,
        }}
      >
        <Text
          style={{
            ...theme.typography.caption,
            fontWeight: selected ? '600' : '400',
            color: theme.colors.textPrimary,
            textAlign: 'center',
            lineHeight: 20,
          }}
        >
          {label}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row' }}>
      {chip('reduce_time', 'Pay the least interest (avalanche)')}
      {chip('reduce_payments', 'Build momentum (snowball)')}
    </View>
  );
}

export const OptimisationSummaryScreen: React.FC<Props> = ({
  confirmedDebts,
  userId,
  apiClient,
  onPortfolioUpdated,
}) => {
  const navigation =
    useNavigation<NativeStackNavigationProp<StrategyStackParamList>>();
  const { extraMonthly, setExtraMonthly } = useStrategyExtraMonthly();
  const { goal: strategyGoal, setGoal: setStrategyGoal } = useStrategyGoal();
  const {
    roundups,
    setEnabled: setRoundupsEnabled,
    roundupsMonthly,
  } = useRoundupData(userId, apiClient);
  const [selectedScenarioId, setSelectedScenarioId] =
    useState<ScenarioId>('roundups');
  const inArrears = useMemo(
    () => hasAnyArrears(confirmedDebts),
    [confirmedDebts]
  );
  const [overpaymentStartDate, setOverpaymentStartDate] = useState<Date>(
    () => startOfToday()
  );
  const [showOverpayDatePicker, setShowOverpayDatePicker] = useState(false);
  const [showAdjustPlan, setShowAdjustPlan] = useState(false);
  const [showCalcDetails, setShowCalcDetails] = useState(false);
  const [auditRecord, setAuditRecord] = useState<AuditRecord | null>(null);
  const [whyModal, setWhyModal] = useState<{
    title: string;
    explanation: string;
    factors: string[];
  } | null>(null);
  const [showConfidenceInfo, setShowConfidenceInfo] = useState(false);
  /** Power-user affordance: show all scenarios on a single side-by-side
   * matrix rather than as a stacked list. Off by default so casual users
   * keep the single-choice flow. */
  const [showSideBySide, setShowSideBySide] = useState(false);

  const auditBundle = useMemo(() => {
    if (confirmedDebts.length === 0) return { result: null, audit: null };
    return computeMultiScenarioStrategyWithAudit({
      debts: mapToPortfolioDebts(confirmedDebts),
      strategy: 'avalanche',
      asOfDate: new Date(),
      extraMonthly,
      roundupsMonthly,
      // v1 UX: spare cash is not shown or used in projections; keep param for API compatibility.
      spareCashMonthly: 0,
      overpaymentStartDate,
      strategyGoal,
      maxScenarios: 3,
    });
  }, [
    confirmedDebts,
    extraMonthly,
    roundupsMonthly,
    strategyGoal,
    overpaymentStartDate,
  ]);

  const scenarios = auditBundle.result;

  const overpaymentStartLabel = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    const start = new Date(
      overpaymentStartDate.getFullYear(),
      overpaymentStartDate.getMonth(),
      overpaymentStartDate.getDate()
    );
    if (start <= d) return 'now';
    return overpaymentStartDate.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [overpaymentStartDate]);

  const selectedModel = useMemo(() => {
    if (!scenarios) return null;
    const found = scenarios.scenarios.find((s) => s.id === selectedScenarioId);
    return found ?? scenarios.scenarios[0] ?? scenarios.baseline;
  }, [scenarios, selectedScenarioId]);

  const baselineTimelineSafe = scenarios?.baseline.timeline ?? [];
  const selectedTimelineSafe = selectedModel?.timeline ?? baselineTimelineSafe;

  const recalcSig = useMemo(() => {
    if (!scenarios || confirmedDebts.length === 0) return '__empty__';
    const fp = confirmedDebts
      .map(
        (d) =>
          `${d.id}:${d.balance}:${d.creditCardBalanceKind ?? ''}:${d.apr}:${d.minimumPayment}`
      )
      .join('|');
    return `${fp}§${extraMonthly}§${roundupsMonthly}§${strategyGoal}§${overpaymentStartDate.toISOString().slice(0, 10)}§${selectedScenarioId}`;
  }, [
    confirmedDebts,
    extraMonthly,
    roundupsMonthly,
    strategyGoal,
    overpaymentStartDate,
    selectedScenarioId,
    scenarios,
  ]);

  // chartBlend intentionally not consumed — the new ScenarioDecisionVisual
  // animates directly from scenario metric changes, not from a timeline morph.
  const {
    blendT,
    showUpdating,
    confirm: recalcConfirm,
    clearConfirm,
    setRecalcReason,
  } = useStrategyRecalcController({
    recalcSig,
    baselineTimeline: baselineTimelineSafe,
    selectedTimeline: selectedTimelineSafe,
    enabled: Boolean(scenarios),
  });

  const prevScenarioMetricsRef = useRef<Record<string, ScenarioMetricLerpSnap>>(
    {}
  );

  useEffect(() => {
    if (!scenarios || blendT < 0.995) return;
    prevScenarioMetricsRef.current = captureScenarioMetricSnaps(scenarios);
  }, [scenarios, blendT]);

  useEffect(() => {
    if (!auditBundle.audit) {
      setAuditRecord(null);
      return;
    }
    setAuditRecord(auditBundle.audit);
    // eslint-disable-next-line no-console
    console.log('[strategy-audit]', auditBundle.audit);
    void saveStrategyAudit(auditBundle.audit);
  }, [auditBundle.audit]);

  const strategyEngine = useMemo(() => {
    return buildStrategyOutput({
      debts: mapToPortfolioDebts(confirmedDebts),
      extraMonthly,
      currentDate: new Date().toISOString().slice(0, 10),
      goal: strategyGoal,
    });
  }, [confirmedDebts, extraMonthly, strategyGoal]);

  const primaryOpportunity = useMemo(() => {
    if (confirmedDebts.length === 0) return null;
    return detectPrimaryDebtOpportunity({
      debts: mapToPortfolioDebts(confirmedDebts),
      strategyGoal,
    });
  }, [confirmedDebts, strategyGoal]);

  if (confirmedDebts.length === 0) {
    return (
      <ScreenSafeArea tabScreen>
        <View style={{ paddingVertical: theme.spacing.lg }}>
          <Text
            style={{
              ...theme.typography.headingMedium,
              marginBottom: 4,
            }}
          >
            Compare scenarios
          </Text>
          <Text
            style={{
              fontSize: 15,
              color: theme.colors.textSecondary,
              marginBottom: theme.spacing.md,
              lineHeight: 20,
            }}
          >
            Compare ways to pay off debt faster using your numbers.
          </Text>
          <EmptyState
            icon="trending-up-outline"
            title="Add your debts first"
            body="Once you've added your debts, we'll compare your current plan against concrete actions — apply roundups, add a monthly overpayment, move a card to 0%, or refinance."
            actionLabel="Add a debt"
            onActionPress={() => {
              const parent = navigation.getParent();
              if (parent) {
                (parent as any).navigate(
                  'Debts' as never,
                  { screen: 'AddDebt' } as never
                );
              }
            }}
          />
          <View style={{ marginTop: theme.spacing.lg }}>
            <PrimaryButton
              title="Explore consolidation & restructuring (demo)"
              onPress={() => navigation.navigate('ConsolidationExplore')}
            />
          </View>
        </View>
      </ScreenSafeArea>
    );
  }

  if (!scenarios) {
    return null;
  }

  const { baseline } = scenarios;
  const altScenarios = scenarios.scenarios;
  const selectedTimeline = selectedModel!.timeline;

  const morphEase = easeOutCubic(blendT);
  const scenarioMorphStyle = {
    opacity: 0.78 + 0.22 * morphEase,
    transform: [{ scale: 0.985 + 0.015 * morphEase }],
  };

  return (
    <ScreenSafeArea tabScreen>
      <ScrollView
        contentContainerStyle={{
          paddingTop: theme.spacing.sm,
          paddingBottom: theme.spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: 4,
          }}
        >
          Compare scenarios
        </Text>
        <Text
          style={{
            fontSize: 15,
            color: theme.colors.textSecondary,
            marginBottom: theme.spacing.sm,
            lineHeight: 20,
          }}
        >
          Compare ways to pay off debt faster using your numbers.
        </Text>
        <Text
          style={{
            fontSize: 12,
            color: theme.colors.textMuted,
            marginBottom: theme.spacing.md,
            lineHeight: 16,
          }}
          accessibilityRole="text"
        >
          ⓘ Illustrative estimates based on your inputs
        </Text>

        {/* Fix 1 — Arrears-aware gate: keep strategy tools out of the way when
            the user has told us they've missed a payment. Pushing
            optimisation in that state is the wrong shape. */}
        {inArrears ? (
          <Card
            style={{
              marginBottom: theme.spacing.md,
              backgroundColor: theme.colors.surfaceMuted,
              borderLeftWidth: 4,
              borderLeftColor: theme.colors.primary,
            }}
          >
            <Text
              style={{
                fontSize: 17,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                marginBottom: theme.spacing.xs,
              }}
            >
              Strategy is paused while you stabilise
            </Text>
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textSecondary,
                lineHeight: 22,
                marginBottom: theme.spacing.sm,
              }}
            >
              You told us you’re behind on a payment. Rather than suggest new
              credit or aggressive overpayments, let’s start with free advice
              — the charities below can speak to your lender on your behalf at
              no cost.
            </Text>
            <DebtHelpSignpost contextNote="Free, confidential, UK non-profit debt help." />
          </Card>
        ) : null}

        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: 4,
          }}
        >
          Your strategy
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginBottom: theme.spacing.sm,
            lineHeight: 18,
          }}
        >
          How extra payments are split across your debts.
        </Text>
        <GoalToggle
          goal={strategyGoal}
          onSelect={(g) => {
            setRecalcReason('goal');
            setStrategyGoal(g);
          }}
        />

        {userId && apiClient && onPortfolioUpdated
          ? confirmedDebts
              .filter(
                (d) =>
                  d.type === 'credit_card' &&
                  d.balance > 0 &&
                  (!d.creditCardBalanceKind ||
                    d.creditCardBalanceKind === 'unknown')
              )
              .map((d) => (
                <CreditCardBalanceKindPrompt
                  key={d.id}
                  debtId={d.id}
                  debtName={d.name}
                  userId={userId}
                  apiClient={apiClient}
                  onUpdated={onPortfolioUpdated}
                  onKindSaved={() => setRecalcReason('balance_type')}
                  currentKind={d.creditCardBalanceKind}
                  compact
                />
              ))
          : null}

        <StrategyRecalcFeedback
          showUpdating={showUpdating}
          confirm={recalcConfirm}
          onConfirmFadeOutComplete={clearConfirm}
        />

        <View>
          <Text
            style={{
              ...theme.typography.headingMedium,
              color: theme.colors.textPrimary,
              marginTop: theme.spacing.md,
              marginBottom: 4,
            }}
          >
            Actions to consider
          </Text>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textMuted,
              marginBottom: theme.spacing.sm,
              lineHeight: 18,
            }}
          >
            Tap a card to compare with your current plan.
          </Text>

          {altScenarios.length > 0 ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: theme.spacing.sm,
              }}
            >
              <View style={{ flex: 1, paddingRight: theme.spacing.sm }}>
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textPrimary,
                    fontWeight: '700',
                  }}
                >
                  Compare side-by-side
                </Text>
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    lineHeight: 18,
                    marginTop: 2,
                  }}
                >
                  Power-user view — all scenarios, one table.
                </Text>
              </View>
              <Switch
                value={showSideBySide}
                onValueChange={setShowSideBySide}
                accessibilityLabel="Toggle side-by-side scenario comparison"
              />
            </View>
          ) : null}
          {showSideBySide && altScenarios.length > 0 ? (
            <ScenarioComparisonTable
              baseline={baseline}
              scenarios={altScenarios}
              scenarioDisplayLabel={(id) => scenarioDisplayLabel(id as ScenarioId)}
              selectedScenarioId={selectedScenarioId}
              onSelectScenario={(id) => {
                setRecalcReason('scenario');
                setSelectedScenarioId(id as ScenarioId);
              }}
            />
          ) : null}
          <ScenarioResultCard
            model={baseline}
            isBaseline
            displayTitle="Current plan"
            compact
            morphStyle={scenarioMorphStyle}
            morphNumeric={{
              blendT,
              from: prevScenarioMetricsRef.current[baseline.id] ?? null,
            }}
          />
          {altScenarios.map((s) => (
            <ScenarioResultCard
              key={s.id}
              model={s}
              displayTitle={scenarioDisplayLabel(s.id)}
              selected={selectedScenarioId === s.id}
              onPress={() => {
                setRecalcReason('scenario');
                setSelectedScenarioId(s.id as ScenarioId);
              }}
              compact
              morphStyle={scenarioMorphStyle}
              morphNumeric={{
                blendT,
                from: prevScenarioMetricsRef.current[s.id] ?? null,
              }}
              onWhy={() =>
                setWhyModal({
                  title: scenarioDisplayLabel(s.id as ScenarioId),
                  explanation: s.explanation,
                  factors: s.explanationFactors ?? [],
                })
              }
              onConfidenceInfo={() => setShowConfidenceInfo(true)}
            />
          ))}
        </View>

        <Modal
          visible={whyModal != null}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setWhyModal(null)}
        >
          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24 }}>
            <Pressable
              onPress={() => setWhyModal(null)}
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                left: 0,
                bottom: 0,
                backgroundColor: 'rgba(28, 27, 25, 0.45)',
              }}
              accessibilityLabel="Dismiss"
            />
            <Card style={{ paddingVertical: 20, paddingHorizontal: 20 }}>
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                  marginBottom: 6,
                }}
              >
                Why this option?
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  lineHeight: 20,
                  marginBottom: theme.spacing.sm,
                }}
              >
                {whyModal?.explanation ?? ''}
              </Text>
              {(whyModal?.factors ?? []).slice(0, 3).map((f, i) => (
                <Text
                  key={i}
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    lineHeight: 20,
                    marginBottom: 6,
                  }}
                >
                  • {f}
                </Text>
              ))}
              <Pressable
                onPress={() => setWhyModal(null)}
                style={{ marginTop: theme.spacing.sm, alignSelf: 'flex-start', paddingVertical: 8 }}
              >
                <Text style={{ fontSize: 16, fontWeight: '600', color: theme.colors.primary }}>
                  Close
                </Text>
              </Pressable>
            </Card>
          </View>
        </Modal>

        <Card style={{ marginBottom: theme.spacing.md }}>
          <ScenarioDecisionVisual
            currentMonthsToPayoff={baseline.metrics.monthsToPayoff}
            currentTotalInterest={baseline.metrics.totalInterest}
            currentDebtFreeLabel={`Debt free: ${payoffLabel(baseline.metrics.payoffDate)}`}
            scenarioMonthsToPayoff={selectedModel!.metrics.monthsToPayoff}
            scenarioTotalInterest={selectedModel!.metrics.totalInterest}
            scenarioDebtFreeLabel={`Debt free: ${payoffLabel(selectedModel!.metrics.payoffDate)}`}
            monthsSaved={selectedModel!.metrics.timeSavedMonths}
            interestSaved={selectedModel!.metrics.interestSaved}
            scenarioLabel={scenarioDisplayLabel(selectedScenarioId)}
            baselineTimeline={baseline.timeline}
            scenarioTimeline={selectedTimeline}
          />
        </Card>

        {(() => {
          // Fix 1 — in arrears we suppress refinance / consolidation pitches.
          // The correct path is free debt advice, which we already surface above.
          if (inArrears) return null;

          const risk = strategyEngine.events.find(
            (e) => e.type === 'interest_free_ending' || e.type === 'balance_transfer'
          );
          const oppCard = opportunityTitleAndBody({
            riskEventMessage: risk?.message ?? null,
            opp: primaryOpportunity,
          });
          if (!oppCard) return null;
          const cta = opportunityCtaTarget(primaryOpportunity, risk?.message ?? null);

          // Consumer Duty: we only have a single modelled `interestSaved`
          // from the opportunity detector here, not three genuine scenarios.
          // `deriveSavingsRange` therefore returns a 'point' result — the UI
          // shows a single number with a caveat rather than manufacturing a
          // range by multiplication.
          const savingsResult = deriveSavingsRange({
            kind: 'pointEstimate',
            interestSavedVsMinimums: primaryOpportunity?.interestSaved ?? 0,
            monthsSavedVsMinimums: primaryOpportunity?.monthsSaved,
            caveat:
              'Single modelled figure for this option. Actual savings depend on qualifying, fees, and sticking to the plan.',
          });
          const hasSavingsSurface = savingsResult.kind !== 'unavailable';

          return (
            <Card
              style={{
                marginBottom: theme.spacing.md,
                borderWidth: 1,
                borderColor: theme.colors.tintPrimaryStrong,
                backgroundColor: theme.colors.surfaceMuted,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginBottom: 6,
                }}
              >
                <Text
                  style={{
                    fontSize: 16,
                    fontWeight: '700',
                    color: theme.colors.textPrimary,
                    flexShrink: 1,
                  }}
                >
                  {oppCard.title}
                </Text>
                <View style={{ marginLeft: 6 }}>
                  <TermTooltip term="scenario" />
                </View>
              </View>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  lineHeight: 20,
                  marginBottom: theme.spacing.sm,
                }}
              >
                {oppCard.body}
              </Text>
              {hasSavingsSurface ? (
                <View style={{ marginBottom: theme.spacing.sm }}>
                  <SavingsRangeStrip result={savingsResult} />
                </View>
              ) : null}
              {oppCard.followUp ? (
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    lineHeight: 20,
                    marginBottom: theme.spacing.sm,
                  }}
                >
                  {oppCard.followUp}
                </Text>
              ) : null}
              <PrimaryButton
                title={cta.label}
                onPress={() => navigation.navigate(cta.screen)}
              />
            </Card>
          );
        })()}

        <View style={{ marginBottom: theme.spacing.lg }}>
          <DebtHelpSignpost
            contextNote="If the stress case feels likely, please talk to one of these free UK services before taking on more credit."
            compact
          />
        </View>

        <Card
          style={{
            marginBottom: theme.spacing.md,
            backgroundColor: theme.colors.surfaceMuted,
          }}
        >
          <Text
            style={{
              fontSize: 16,
              fontWeight: '700',
              color: theme.colors.textPrimary,
              marginBottom: 6,
            }}
          >
            What this means
          </Text>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
              lineHeight: 20,
            }}
          >
            {strategyEngine.events[0]?.message ??
              (selectedModel!.metrics.timeSavedMonths >= 1
                ? `This option finishes about ${Math.round(
                    selectedModel!.metrics.timeSavedMonths
                  )} month(s) sooner in the model.`
                : selectedModel!.metrics.interestSaved >= 1
                  ? `This option saves about £${Math.round(
                      selectedModel!.metrics.interestSaved
                    )} in interest in the model.`
                  : 'This comparison is illustrative — use it to decide what feels realistic for you.')}
          </Text>
        </Card>

        <Pressable
          onPress={() => setShowAdjustPlan((v) => !v)}
          style={{
            paddingVertical: theme.spacing.sm,
            marginBottom: theme.spacing.sm,
          }}
        >
          <Text style={{ color: theme.colors.primary, fontWeight: '600', fontSize: 16 }}>
            {showAdjustPlan ? 'Hide plan controls' : 'Adjust your plan'}
          </Text>
        </Pressable>

        {showAdjustPlan ? (
          <Card style={{ marginBottom: theme.spacing.md }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: theme.spacing.md,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    ...theme.typography.body,
                    color: theme.colors.textPrimary,
                    fontWeight: '500',
                  }}
                >
                  Include roundups
                </Text>
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textSecondary,
                    marginTop: 2,
                  }}
                >
                  ~£{Math.round(roundups.estimatedMonthly)}/month from spending
                </Text>
              </View>
              <Switch
                value={roundups.enabled}
                onValueChange={(v) => {
                  setRecalcReason('roundups');
                  setRoundupsEnabled(v);
                }}
                trackColor={{
                  false: theme.colors.border,
                  true: theme.colors.tintPrimary,
                }}
                thumbColor={theme.colors.primary}
              />
            </View>

            <StepperRow
              label="Extra monthly (overpay scenarios)"
              valueText={`£${extraMonthly}/month`}
              onDec={() => {
                setRecalcReason('overpay');
                setExtraMonthly((x) => Math.max(0, x - 5));
              }}
              onInc={() => {
                setRecalcReason('overpay');
                setExtraMonthly((x) => Math.min(500, x + 5));
              }}
              decDisabled={extraMonthly <= 0}
              incDisabled={extraMonthly >= 500}
            />
            <View style={{ marginBottom: theme.spacing.md }}>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  marginBottom: 4,
                }}
              >
                Start overpayments
              </Text>
              <Pressable
                onPress={() => setShowOverpayDatePicker(true)}
                style={{
                  paddingVertical: 12,
                  paddingHorizontal: 16,
                  borderRadius: theme.radius.button,
                  backgroundColor: theme.colors.tintPrimary,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Text
                  style={{
                    ...theme.typography.body,
                    fontWeight: '600',
                    color: theme.colors.textPrimary,
                    textAlign: 'center',
                  }}
                >
                  {overpaymentStartLabel === 'now'
                    ? 'Today'
                    : overpaymentStartDate.toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                </Text>
              </Pressable>
            </View>
            {showOverpayDatePicker ? (
              <DateTimePicker
                value={overpaymentStartDate}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                minimumDate={startOfToday()}
                maximumDate={
                  (() => {
                    const d = new Date();
                    d.setFullYear(d.getFullYear() + 25);
                    return d;
                  })()
                }
                onChange={(event, date) => {
                  if (Platform.OS === 'android') {
                    setShowOverpayDatePicker(false);
                  }
                  if (event.type === 'dismissed' && Platform.OS === 'ios') {
                    setShowOverpayDatePicker(false);
                    return;
                  }
                  if (date) {
                    setRecalcReason('overpay_date');
                    setOverpaymentStartDate(date);
                  }
                }}
              />
            ) : null}
            {Platform.OS === 'ios' && showOverpayDatePicker ? (
              <Pressable
                onPress={() => setShowOverpayDatePicker(false)}
                style={{ marginTop: theme.spacing.sm, alignSelf: 'center' }}
              >
                <Text style={{ color: theme.colors.primary, fontWeight: '600' }}>
                  Done
                </Text>
              </Pressable>
            ) : null}
          </Card>
        ) : null}

        {__DEV__ ? (
          <>
            <Pressable
              onPress={() => setShowCalcDetails((v) => !v)}
              style={{ paddingVertical: theme.spacing.sm }}
            >
              <Text style={{ color: theme.colors.textSecondary, fontWeight: '600', fontSize: 15 }}>
                {showCalcDetails ? 'Hide calculation details (dev)' : 'Show calculation details (dev)'}
              </Text>
            </Pressable>
            {showCalcDetails ? (
              <Card style={{ marginBottom: theme.spacing.md, backgroundColor: theme.colors.surfaceMuted }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary, marginBottom: 6 }}>
                  Calculation details (debug)
                </Text>
                <Text style={{ ...theme.typography.caption, color: theme.colors.textMuted, lineHeight: 18 }}>
                  {auditRecord ? JSON.stringify(auditRecord, null, 2) : 'No audit available.'}
                </Text>
              </Card>
            ) : null}
          </>
        ) : null}

        <Modal
          visible={showConfidenceInfo}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setShowConfidenceInfo(false)}
        >
          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24 }}>
            <Pressable
              onPress={() => setShowConfidenceInfo(false)}
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                left: 0,
                bottom: 0,
                backgroundColor: 'rgba(28, 27, 25, 0.45)',
              }}
              accessibilityLabel="Dismiss"
            />
            <Card style={{ paddingVertical: 20, paddingHorizontal: 20 }}>
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                  marginBottom: 6,
                }}
              >
                What do confidence labels mean?
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  lineHeight: 20,
                  marginBottom: theme.spacing.sm,
                }}
              >
                {CONFIDENCE_RUBRIC.summary}
              </Text>
              {CONFIDENCE_RUBRIC.bullets.map((b, i) => (
                <Text
                  key={i}
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textPrimary,
                    lineHeight: 20,
                    marginBottom: 6,
                  }}
                >
                  • {b}
                </Text>
              ))}
              <Pressable
                onPress={() => setShowConfidenceInfo(false)}
                style={{ marginTop: theme.spacing.sm, alignSelf: 'flex-start', paddingVertical: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Text style={{ fontSize: 16, fontWeight: '600', color: theme.colors.primary }}>
                  Close
                </Text>
              </Pressable>
            </Card>
          </View>
        </Modal>
      </ScrollView>
    </ScreenSafeArea>
  );
};
