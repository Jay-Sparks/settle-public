import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CandidateDebt } from '@debtwise/core';
import { hasAnyArrears } from '@debtwise/core';
import { theme } from '../ui/theme';
import { Card } from '../ui/Card';

/**
 * The top-of-dashboard "one action" card.
 *
 * Behavioural role: overwhelmed / passive / first-time users need a single
 * prioritised next step, not a grid of competing cards. The ordering below
 * is deliberate and vulnerability-aware:
 *
 *   1. Arrears  — stabilise + signpost advice, never optimise
 *   2. Unsustainable minimum — flag without pushing refinance
 *   3. Roundups off — low-friction habit
 *   4. No active attention needed — neutral check-in copy
 *
 * We explicitly do NOT show a refinance/transfer action here: pushing new
 * credit from the top of the dashboard is the wrong shape for a debt app.
 */

export type NextStepKind =
  | 'arrears'
  | 'unsustainable_minimum'
  | 'apply_roundups'
  | 'enable_roundups'
  | 'check_in';

export type NextStepAction =
  | { kind: 'openMethodology' }
  | { kind: 'openDebtHelp' }
  | { kind: 'openMonthlyProgress' }
  | { kind: 'openStrategy' }
  | { kind: 'openRoundups' }
  | { kind: 'applyRoundups' };

export type NextStep = {
  kind: NextStepKind;
  title: string;
  body: string;
  ctaLabel: string;
  action: NextStepAction;
  /** 'calm' for safety/arrears framing; 'action' for normal nudges. */
  tone: 'calm' | 'action';
};

type Inputs = {
  debts: CandidateDebt[];
  roundupsEnabled: boolean;
  /** Balance of roundups waiting to be applied (£). Fix 8 promotion trigger. */
  roundupBalancePendingApply?: number;
  /** Kinds the user has actively snoozed (honoured unless safety-critical). */
  snoozedKinds?: ReadonlySet<NextStepKind>;
};

function anyMinimumBarelyCoversInterest(debts: CandidateDebt[]): boolean {
  for (const d of debts) {
    if (d.balance <= 0) continue;
    const monthlyInterest = (d.balance * (d.apr / 100)) / 12;
    // Treat "barely covers" as min <= interest + ~£5 cushion, which usually
    // means the debt makes near-zero progress month on month.
    if (d.minimumPayment <= monthlyInterest + 5) return true;
  }
  return false;
}

export function deriveNextStep(input: Inputs): NextStep {
  const {
    debts,
    roundupsEnabled,
    roundupBalancePendingApply,
    snoozedKinds,
  } = input;

  const isSnoozed = (k: NextStepKind): boolean =>
    !!snoozedKinds && snoozedKinds.has(k);

  // Safety-critical kinds ignore snooze state.
  if (hasAnyArrears(debts)) {
    return {
      kind: 'arrears',
      title: 'Let’s get you stable first',
      body: 'You’ve told us you’re behind on a payment. Free, confidential UK debt charities can help you work out a plan with your lender — before anything else.',
      ctaLabel: 'See free debt help',
      action: { kind: 'openDebtHelp' },
      tone: 'calm',
    };
  }

  if (anyMinimumBarelyCoversInterest(debts)) {
    return {
      kind: 'unsustainable_minimum',
      title: 'One of your minimums barely covers interest',
      body: 'At that rate, the balance hardly moves. Open your strategy to see what a small extra payment would do, and when free debt advice might help.',
      ctaLabel: 'Review options',
      action: { kind: 'openStrategy' },
      tone: 'calm',
    };
  }

  // Fix 8 — roundups-ready is the single highest-intent moment. When the user
  // already opted in and has a non-trivial pending pot, promote "apply now"
  // to the primary card instead of leaving it buried under Debts → Roundups.
  const pendingRoundups = roundupBalancePendingApply ?? 0;
  if (
    roundupsEnabled &&
    pendingRoundups >= 5 &&
    !isSnoozed('apply_roundups')
  ) {
    return {
      kind: 'apply_roundups',
      title: `£${pendingRoundups.toFixed(2)} in roundups is ready to apply`,
      body: 'This is money you already rounded up from everyday spending. Sending it now moves your debt-free date forward by a small step, today.',
      ctaLabel: 'Apply roundups now',
      action: { kind: 'applyRoundups' },
      tone: 'action',
    };
  }

  if (!roundupsEnabled && !isSnoozed('enable_roundups')) {
    return {
      kind: 'enable_roundups',
      title: 'Roundups can chip in without changing your budget',
      body: 'Round up everyday spending on linked accounts and choose when to apply it. You can turn it off any time.',
      ctaLabel: 'See roundups',
      action: { kind: 'openRoundups' },
      tone: 'action',
    };
  }

  return {
    kind: 'check_in',
    title: 'Your plan looks quiet this week',
    body: 'Nothing urgent to act on. Tap below for a 30-second summary of how this month is going.',
    ctaLabel: 'See this month',
    action: { kind: 'openMonthlyProgress' },
    tone: 'calm',
  };
}

type Props = {
  step: NextStep;
  onActionPress: (action: NextStepAction) => void;
  /** Called when the user snoozes this kind for 30 days. Not invoked for
   * safety-critical kinds (arrears / unsustainable_minimum). */
  onSnooze?: (kind: NextStepKind) => void;
};

/** Kinds that are always surfaced, i.e. the snooze affordance is suppressed. */
const NON_SNOOZABLE_KINDS: ReadonlySet<NextStepKind> = new Set([
  'arrears',
  'unsustainable_minimum',
  'check_in',
]);

export const NextStepCard: React.FC<Props> = ({
  step,
  onActionPress,
  onSnooze,
}) => {
  const isCalm = step.tone === 'calm';
  const canSnooze = onSnooze && !NON_SNOOZABLE_KINDS.has(step.kind);
  return (
    <Card
      style={{
        marginBottom: theme.spacing.sm,
        borderLeftWidth: 4,
        borderLeftColor: isCalm
          ? theme.colors.primary
          : theme.colors.tintPrimaryStrong,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginBottom: 6,
        }}
      >
        <Ionicons
          name={isCalm ? 'heart-outline' : 'flag-outline'}
          size={18}
          color={theme.colors.primary}
          style={{ marginRight: 6 }}
        />
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.primary,
            fontWeight: '700',
            letterSpacing: 0.5,
            textTransform: 'uppercase',
          }}
        >
          Your next step
        </Text>
      </View>
      <Text
        style={{
          fontSize: 18,
          fontWeight: '700',
          color: theme.colors.textPrimary,
          marginBottom: 4,
        }}
      >
        {step.title}
      </Text>
      <Text
        style={{
          ...theme.typography.body,
          color: theme.colors.textSecondary,
          lineHeight: 22,
          marginBottom: theme.spacing.sm,
        }}
      >
        {step.body}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={step.ctaLabel}
          onPress={() => onActionPress(step.action)}
          style={{
            backgroundColor: theme.colors.primary,
            borderRadius: theme.radius.button,
            paddingVertical: 10,
            paddingHorizontal: 16,
          }}
        >
          <Text
            style={{
              color: theme.colors.onPrimary,
              fontWeight: '600',
            }}
          >
            {step.ctaLabel}
          </Text>
        </TouchableOpacity>
        {canSnooze ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Not now — hide this for 30 days"
            onPress={() => onSnooze?.(step.kind)}
            style={{
              paddingVertical: 10,
              paddingHorizontal: 12,
              borderRadius: theme.radius.button,
              backgroundColor: theme.colors.surfaceMuted,
            }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                fontWeight: '600',
              }}
            >
              Not now (30d)
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </Card>
  );
};
