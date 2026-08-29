import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  computeStrategyScenarios,
  type CandidateDebt,
  type DebtPortfolio,
} from '@debtwise/core';
import { ScenarioComparisonChart } from '../../components/ScenarioComparisonChart';
import {
  firstSessionPortfolioInsight,
  minimumCoversInterest,
} from '../../debt/firstSessionDebt';
import { theme } from '../../ui/theme';
import { ScreenSafeArea } from '../../ui/ScreenSafeArea';
import { PrimaryButton } from '../../ui/PrimaryButton';
import { DebtHelpSignpost } from '../../components/DebtHelpSignpost';
import { LegalFooter } from '../../components/LegalFooter';
import { saveFirstSessionWowSnapshot } from '../../utils/firstSessionWowSnapshot';

/**
 * Unified Portfolio Discovery / Plan screen — replaces the old
 * FirstPlanWowScreen + FirstInsightScreen sequence with a single screen that
 * works for one debt OR many. We render risk insights inline so the user
 * doesn't bounce between a "wow" beat and a separate "insight" beat that
 * felt disconnected.
 */

// Default to £0 so we never anchor the user toward overpayment they haven't
// said they can afford — the copy below says "£0 is a valid answer" and the
// input now matches.
const DEFAULT_OVERPAY_EXTRA = 0;
const MAX_OVERPAY_EXTRA = 500;

/** Preset chips shown next to the custom input. */
const OVERPAY_PRESETS: ReadonlyArray<number> = [0, 25, 50, 100];

type Props = {
  debts: CandidateDebt[];
  onBack: () => void;
  /**
   * Continue toward auth + persistence. Reports whether the baseline
   * simulation hit the long-horizon cap so callers can persist that fact in
   * the checkpoint and reuse it elsewhere.
   */
  onContinue: (baselineVeryLong: boolean) => void;
};

function clampOverpay(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_OVERPAY_EXTRA, Math.round(n)));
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

function gbp(n: number): string {
  return `£${Math.round(n).toLocaleString('en-GB')}`;
}

export const FirstPlanScreen: React.FC<Props> = ({
  debts,
  onBack,
  onContinue,
}) => {
  const [overpayInput, setOverpayInput] = useState<string>(
    String(DEFAULT_OVERPAY_EXTRA)
  );
  const overpayExtra = clampOverpay(
    parseFloat(overpayInput.replace(/[^0-9.]/g, '')) || 0
  );

  const totalBalance = useMemo(
    () => debts.reduce((sum, d) => sum + Math.max(0, d.balance), 0),
    [debts]
  );

  const portfolioDebts = useMemo(() => mapToPortfolioDebts(debts), [debts]);

  const scenarios = useMemo(() => {
    return computeStrategyScenarios({
      debts: portfolioDebts,
      strategy: 'avalanche',
      extraMonthly: overpayExtra,
      roundupsMonthly: 0,
      strategyGoal: 'reduce_time',
    });
  }, [portfolioDebts, overpayExtra]);

  const baseline = scenarios?.baseline;
  const overpay = scenarios?.overpayMonthly;
  const timelines = scenarios?.timelines;

  const baselineVeryLong = !!baseline?.metrics?.veryLongRepaymentPeriod;
  const insight = useMemo(
    () => firstSessionPortfolioInsight(debts, baselineVeryLong),
    [debts, baselineVeryLong]
  );
  const atRiskDebtCount = useMemo(
    () =>
      debts.filter(
        (d) => d.isInArrears === true || !minimumCoversInterest(d)
      ).length,
    [debts]
  );

  if (!scenarios || !baseline || !overpay || !timelines) {
    return (
      <ScreenSafeArea style={{ padding: theme.spacing.lg }}>
        <Text
          style={{
            ...theme.typography.body,
            color: theme.colors.textSecondary,
            marginBottom: theme.spacing.md,
          }}
        >
          We couldn&apos;t build a plan from those numbers. Try adjusting a
          balance or minimum payment.
        </Text>
        <PrimaryButton title="Go back" onPress={onBack} />
      </ScreenSafeArea>
    );
  }

  const b = baseline.metrics;
  const o = overpay.metrics;

  // Hardening: we must NOT surface a concrete debt-free date when the model
  // cannot give a reliable projection. This covers two overlapping cases:
  // (a) baseline hit the long-horizon simulation cap, and
  // (b) any row is in arrears (user self-declared stabilising mode).
  // In either case we drop the headline date line entirely and fall back to
  // factual framing. Numbers that *can* still be trusted (monthsToPayoff /
  // totalInterest are clamped by the cap, and can mislead for veryLong — so
  // we also hide those for the veryLong case).
  const anyArrears = debts.some((d) => d.isInArrears === true);
  const suppressHeroDate = baselineVeryLong || anyArrears;
  // Also suppress the with-overpayment "estimated debt-free around …" line
  // when the baseline itself is unreliable — an overpay scenario that inherits
  // the same veryLong cap gives an equally unreliable date.
  const suppressOverpayDate = baselineVeryLong;

  const insightCopy = (() => {
    if (insight === 'working') {
      return {
        headline:
          debts.length > 1
            ? 'Your current payments are reducing your balances (in this model)'
            : 'Your current payments are reducing your balance (in this model)',
        body: 'At the numbers you entered, your minimums cover interest and chip away at the balances. Any extra payments speed that up — but only if you can spare them.',
      };
    }
    if (baselineVeryLong) {
      return {
        headline:
          'Your current payments may take a very long time to clear these debts',
        body: 'Our simulation caps how far ahead we look. At these numbers, payoff would take many years — long enough that the model can’t project a clear date. Free impartial help is available if you’d like to talk through options.',
      };
    }
    return {
      headline:
        atRiskDebtCount > 1
          ? `${atRiskDebtCount} of your debts may not be moving forward`
          : 'One of your debts may not be moving forward',
      body: 'On at least one debt the minimum may not cover the monthly interest, so the balance could drift upward. You don’t need to fix this on your own — free impartial help is available.',
    };
  })();

  return (
    <ScreenSafeArea style={{ flex: 1, paddingVertical: theme.spacing.md }}>
      <TouchableOpacity onPress={onBack} style={{ marginBottom: theme.spacing.sm }}>
        <Text style={{ color: theme.colors.primary, fontWeight: '600' }}>
          ← Back
        </Text>
      </TouchableOpacity>

      <ScrollView showsVerticalScrollIndicator={false}>
        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.xs,
          }}
        >
          {debts.length === 1 ? 'Your debt-free plan' : 'Your portfolio plan'}
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginBottom: theme.spacing.md,
          }}
        >
          Illustrative model — not financial advice.
        </Text>

        <View
          style={{
            backgroundColor: theme.colors.surfaceMuted,
            borderRadius: theme.radius.card,
            padding: theme.spacing.md,
            marginBottom: theme.spacing.md,
          }}
        >
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
              marginBottom: 6,
            }}
          >
            {debts.length === 1
              ? 'Your debt'
              : `${debts.length} debts • total balance`}
          </Text>
          <Text
            style={{
              ...theme.typography.numberLarge,
              color: theme.colors.textPrimary,
              marginBottom: theme.spacing.sm,
            }}
          >
            {gbp(totalBalance)}
          </Text>
          {suppressHeroDate ? (
            <>
              <Text
                style={{
                  ...theme.typography.body,
                  color: theme.colors.textPrimary,
                  fontWeight: '700',
                  lineHeight: 22,
                }}
              >
                {anyArrears
                  ? 'We can’t give a reliable debt-free date while you’re catching up'
                  : 'We can’t give a reliable debt-free date at these numbers'}
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  marginTop: 6,
                  lineHeight: 18,
                }}
              >
                {anyArrears
                  ? 'Focusing on stabilising comes first. We’ll still help you compare options below — without promising a specific date.'
                  : 'At current payments the model can’t project a clear date. The scenarios below still show the shape of the change any extra payments would make.'}
              </Text>
            </>
          ) : (
            <>
              <Text
                style={{
                  ...theme.typography.body,
                  color: theme.colors.textPrimary,
                  fontWeight: '700',
                }}
              >
                Estimated debt-free around {payoffLabel(b.payoffDate)}
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  marginTop: 6,
                }}
              >
                {b.monthsToPayoff} months · about {gbp(b.totalInterest)} total
                interest in this model
              </Text>
            </>
          )}

          {/* One-line strategy transparency — tells the user we ordered their
              debts by highest APR and that they can switch later. No new
              decision, just honesty about the default. */}
          {debts.length > 1 && !suppressHeroDate ? (
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                marginTop: theme.spacing.sm,
                lineHeight: 18,
              }}
            >
              Ordered to pay the least interest first (avalanche). You can
              switch to clearing a debt soonest (snowball) later.
            </Text>
          ) : null}
        </View>

        <Text
          style={{
            fontSize: 15,
            fontWeight: '600',
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.xs,
          }}
        >
          How much extra could you comfortably manage each month?
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginBottom: theme.spacing.sm,
            lineHeight: 18,
          }}
        >
          £0 is a valid answer. We don’t assume you have extra to pay — only try
          a number that wouldn’t stretch your monthly budget.
        </Text>
        {/* Preset chips — removes the £25 anchor default. Tapping a chip
            populates the input; the input remains the source of truth. */}
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            marginBottom: theme.spacing.sm,
          }}
        >
          {OVERPAY_PRESETS.map((preset) => {
            const selected = overpayExtra === preset;
            return (
              <TouchableOpacity
                key={preset}
                onPress={() => setOverpayInput(String(preset))}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`Set extra monthly to ${preset} pounds`}
                style={{
                  paddingVertical: theme.spacing.xs,
                  paddingHorizontal: theme.spacing.sm,
                  borderRadius: theme.radius.button,
                  borderWidth: 1,
                  borderColor: selected
                    ? theme.colors.primary
                    : theme.colors.border,
                  backgroundColor: selected
                    ? theme.colors.tintPrimary
                    : theme.colors.surface,
                  marginRight: theme.spacing.xs,
                  marginBottom: theme.spacing.xs,
                }}
              >
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: selected
                      ? theme.colors.primary
                      : theme.colors.textPrimary,
                    fontWeight: '700',
                  }}
                >
                  {preset === 0 ? '£0' : `£${preset}`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: theme.spacing.md,
          }}
        >
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textPrimary,
              marginRight: 8,
            }}
          >
            £
          </Text>
          <TextInput
            value={overpayInput}
            onChangeText={(t) => setOverpayInput(t.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            placeholder="Custom"
            placeholderTextColor={theme.colors.textMuted}
            accessibilityLabel="Extra monthly amount in pounds"
            style={{
              ...theme.field,
              flex: 1,
              fontSize: theme.typography.body.fontSize,
              color: theme.colors.textPrimary,
            }}
          />
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textMuted,
              marginLeft: 8,
            }}
          >
            / month
          </Text>
        </View>

        <View
          style={{
            borderWidth: 1,
            borderColor: theme.colors.tintPrimaryStrong,
            backgroundColor: theme.colors.tintPrimary,
            borderRadius: theme.radius.card,
            padding: theme.spacing.md,
            marginBottom: theme.spacing.md,
          }}
        >
          <Text
            style={{
              fontSize: 14,
              fontWeight: '600',
              color: theme.colors.primary,
              marginBottom: 8,
            }}
          >
            {overpayExtra > 0
              ? `With an extra £${overpayExtra}/month (in this model)`
              : 'Keeping to your current payments (in this model)'}
          </Text>
          {suppressOverpayDate ? (
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textPrimary,
                lineHeight: 22,
              }}
            >
              → Still a long horizon at these numbers. The shape of the change
              shows below.
            </Text>
          ) : (
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textPrimary,
                lineHeight: 22,
              }}
            >
              → Estimated debt-free around {payoffLabel(o.payoffDate)}
            </Text>
          )}
          {overpayExtra > 0 ? (
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                marginTop: 6,
              }}
            >
              → About {gbp(Math.max(0, b.totalInterest - o.totalInterest))} less
              interest in this illustration
            </Text>
          ) : null}
        </View>

        <Text
          style={{
            fontSize: 13,
            fontWeight: '600',
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.sm,
          }}
        >
          How your balance could fall
        </Text>
        <View style={{ marginBottom: theme.spacing.md }}>
          <ScenarioComparisonChart
            baselineTimeline={timelines.baseline}
            selectedTimeline={timelines.overpay}
            baselineDebtFreeLabel={
              suppressHeroDate ? 'Long horizon' : payoffLabel(b.payoffDate)
            }
            scenarioDebtFreeLabel={
              suppressOverpayDate ? 'Long horizon' : payoffLabel(o.payoffDate)
            }
            monthsSaved={o.timeSavedMonths}
            interestSaved={o.interestSaved}
          />
        </View>

        <View
          style={{
            borderWidth: 1,
            borderColor:
              insight === 'at_risk'
                ? theme.colors.error
                : theme.colors.border,
            backgroundColor:
              insight === 'at_risk'
                ? theme.colors.surfaceMuted
                : theme.colors.surface,
            borderRadius: theme.radius.card,
            padding: theme.spacing.md,
            marginBottom: theme.spacing.md,
          }}
        >
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textPrimary,
              fontWeight: '700',
              marginBottom: 6,
              lineHeight: 22,
            }}
          >
            {insightCopy.headline}
          </Text>
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textSecondary,
              lineHeight: 22,
            }}
          >
            {insightCopy.body}
          </Text>
        </View>

        {insight === 'at_risk' ? (
          <View style={{ marginBottom: theme.spacing.md }}>
            <DebtHelpSignpost
              contextNote="If repayments feel unmanageable, these UK non-profits can talk through options with you for free."
            />
          </View>
        ) : null}

        <PrimaryButton
          title="Save plan"
          onPress={() => {
            // Only pin the "wow" snapshot for the dashboard bridge when the
            // projection is actually reliable. If the baseline hit the
            // long-horizon cap or the user is currently in arrears, showing a
            // concrete date on the dashboard's acknowledgement card would
            // contradict this screen. Skip the write — the dashboard hero
            // will compute whatever is appropriate at render time.
            if (!suppressHeroDate) {
              void saveFirstSessionWowSnapshot({
                totalBalance,
                monthsToPayoff: b.monthsToPayoff,
                debtFreeDateIso: b.payoffDate,
                totalInterest: b.totalInterest,
                extraMonthly: overpayExtra,
                baselineVeryLong,
                debtCount: debts.length,
              });
            }
            onContinue(baselineVeryLong);
          }}
        />
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            textAlign: 'center',
            marginTop: theme.spacing.sm,
            lineHeight: 18,
          }}
        >
          Next, we&apos;ll secure your account with your email so this plan
          isn&apos;t lost. No card details.
        </Text>
        <LegalFooter />
        <View style={{ height: theme.spacing.lg }} />
      </ScrollView>
    </ScreenSafeArea>
  );
};
