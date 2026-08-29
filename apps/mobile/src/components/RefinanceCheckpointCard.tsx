import React, { useMemo } from 'react';
import { Pressable, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../ui/theme';
import { Card } from '../ui/Card';
import type {
  RefinanceCheckpoint,
  RefinanceCheckpointPhase,
  RefinanceChecklistState,
  RefinanceOutcome,
} from '../utils/refinanceCheckpointStore';
import {
  daysUntilPromoEnd,
  phaseForCheckpoint,
} from '../utils/refinanceCheckpointStore';

/**
 * RefinanceCheckpointCard — the closed-loop dashboard surface for Smart
 * Refinance. Panel review flagged that the checkpoint was being persisted
 * but never resurfaced anywhere — the user "drops off a cliff" after they
 * tap "I applied". This card fixes that by giving every phase of the
 * checkpoint its own concrete, calm UI:
 *
 *   'active'        — inside the promo window: show checklist + monthly target.
 *   'winding_down'  — under 30 days to promo end: nudge to clear or refinance.
 *   'retrospective' — promo ended + outcome not captured: "How did it go?".
 *   'dormant'       — outcome captured; card hides itself.
 *
 * All CTAs are screen-local — this component never fires a product purchase,
 * only captures state or navigates the user to a relevant place in-app.
 */

export type RefinanceCheckpointCardAction =
  | { kind: 'toggleChecklist'; item: keyof RefinanceChecklistState }
  | { kind: 'dismissCheckpoint' }
  | { kind: 'openStrategy' }
  | { kind: 'openSmartRefinance' }
  | { kind: 'recordOutcome'; outcome: RefinanceOutcome };

type Props = {
  checkpoint: RefinanceCheckpoint;
  onAction: (action: RefinanceCheckpointCardAction) => void;
};

const CHECKLIST_ITEMS: Array<{
  key: keyof RefinanceChecklistState;
  label: string;
  hint: string;
}> = [
  {
    key: 'confirmedFees',
    label: 'Fee and APR after promo confirmed',
    hint: 'Know what you pay if the balance isn’t cleared in time.',
  },
  {
    key: 'confirmedCreditLimit',
    label: 'New card limit covers the transfer',
    hint: 'If the new limit is smaller than your plan, the rest stays on the old card.',
  },
  {
    key: 'transferredBalance',
    label: 'Balance transferred to the new card',
    hint: 'This can take a few days. Check the old card statement.',
  },
  {
    key: 'setStandingOrder',
    label: 'Standing order set to the monthly target',
    hint: 'Automation is what makes "clear it in time" actually happen.',
  },
];

function formatMoney(n: number): string {
  return `£${Math.max(0, Math.round(n)).toLocaleString('en-GB')}`;
}

export const RefinanceCheckpointCard: React.FC<Props> = ({
  checkpoint,
  onAction,
}) => {
  const phase: RefinanceCheckpointPhase = useMemo(
    () => phaseForCheckpoint(checkpoint),
    [checkpoint]
  );

  if (phase === 'dormant') return null;

  const days = daysUntilPromoEnd(checkpoint);
  const debtLabel = checkpoint.debtLabel ?? 'your balance';

  return (
    <Card
      style={{
        marginBottom: theme.spacing.lg,
        paddingVertical: theme.spacing.md,
        paddingHorizontal: theme.spacing.md,
        borderLeftWidth: 4,
        borderLeftColor:
          phase === 'retrospective'
            ? theme.colors.primary
            : phase === 'winding_down'
              ? '#D97706'
              : theme.colors.primary,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginBottom: 4,
        }}
      >
        <Ionicons
          name="swap-horizontal-outline"
          size={16}
          color={theme.colors.primary}
          style={{ marginRight: 6 }}
        />
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.primary,
            fontWeight: '700',
            textTransform: 'uppercase',
            letterSpacing: 0.5,
          }}
        >
          Your refinance plan
        </Text>
      </View>

      {phase === 'active' ? (
        <ActiveView
          checkpoint={checkpoint}
          days={days}
          debtLabel={debtLabel}
          onAction={onAction}
        />
      ) : null}

      {phase === 'winding_down' ? (
        <WindingDownView
          checkpoint={checkpoint}
          days={days}
          debtLabel={debtLabel}
          onAction={onAction}
        />
      ) : null}

      {phase === 'retrospective' ? (
        <RetrospectiveView
          checkpoint={checkpoint}
          debtLabel={debtLabel}
          onAction={onAction}
        />
      ) : null}
    </Card>
  );
};

const ActiveView: React.FC<{
  checkpoint: RefinanceCheckpoint;
  days: number | null;
  debtLabel: string;
  onAction: (a: RefinanceCheckpointCardAction) => void;
}> = ({ checkpoint, days, debtLabel, onAction }) => {
  const daysLine =
    days == null
      ? 'Promo end date not set.'
      : days > 0
        ? `${days} day${days === 1 ? '' : 's'} until your 0% promo ends.`
        : 'Promo has ended — see the retrospective below.';

  return (
    <View>
      <Text
        style={{
          fontSize: 17,
          fontWeight: '700',
          color: theme.colors.textPrimary,
          marginBottom: 2,
        }}
      >
        {`Clearing ${formatMoney(checkpoint.transferAmount)} on ${debtLabel}`}
      </Text>
      <Text
        style={{
          ...theme.typography.body,
          color: theme.colors.textSecondary,
          lineHeight: 22,
          marginBottom: theme.spacing.sm,
        }}
      >
        {daysLine}{' '}
        Monthly target:{' '}
        <Text style={{ fontWeight: '700', color: theme.colors.textPrimary }}>
          {formatMoney(checkpoint.monthlyTarget)}/mo
        </Text>
      </Text>
      <View style={{ marginBottom: theme.spacing.sm }}>
        {CHECKLIST_ITEMS.map((item) => {
          const done = Boolean(checkpoint.checklist?.[item.key]);
          return (
            <Pressable
              key={item.key}
              onPress={() =>
                onAction({ kind: 'toggleChecklist', item: item.key })
              }
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done }}
              style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                paddingVertical: 8,
              }}
            >
              <Ionicons
                name={done ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={
                  done ? theme.colors.primary : theme.colors.textMuted
                }
                style={{ marginRight: 10, marginTop: 1 }}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    ...theme.typography.body,
                    color: done
                      ? theme.colors.textSecondary
                      : theme.colors.textPrimary,
                    fontWeight: '600',
                    textDecorationLine: done ? 'line-through' : 'none',
                  }}
                >
                  {item.label}
                </Text>
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    lineHeight: 18,
                    marginTop: 2,
                  }}
                >
                  {item.hint}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <TouchableOpacity
        onPress={() => onAction({ kind: 'dismissCheckpoint' })}
        accessibilityRole="button"
        accessibilityLabel="I no longer need this reminder"
        style={{ alignSelf: 'flex-start' }}
      >
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.primary,
            fontWeight: '600',
          }}
        >
          I no longer need this reminder
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const WindingDownView: React.FC<{
  checkpoint: RefinanceCheckpoint;
  days: number | null;
  debtLabel: string;
  onAction: (a: RefinanceCheckpointCardAction) => void;
}> = ({ checkpoint, days, debtLabel, onAction }) => {
  return (
    <View>
      <Text
        style={{
          fontSize: 17,
          fontWeight: '700',
          color: theme.colors.textPrimary,
          marginBottom: 4,
        }}
      >
        {days != null && days > 0
          ? `${days} day${days === 1 ? '' : 's'} left on your 0% promo`
          : 'Your 0% promo is ending soon'}
      </Text>
      <Text
        style={{
          ...theme.typography.body,
          color: theme.colors.textSecondary,
          lineHeight: 22,
          marginBottom: theme.spacing.md,
        }}
      >
        Keep paying {formatMoney(checkpoint.monthlyTarget)}/mo on {debtLabel} to
        clear before the standard APR kicks in. If that’s not realistic,
        compare options again now — not after the jump.
      </Text>
      <TouchableOpacity
        onPress={() => onAction({ kind: 'openSmartRefinance' })}
        accessibilityRole="button"
        style={{
          paddingVertical: 12,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.button,
          backgroundColor: theme.colors.primary,
          alignItems: 'center',
          marginBottom: 8,
        }}
      >
        <Text
          style={{
            color: theme.colors.onPrimary,
            fontWeight: '600',
            fontSize: 15,
          }}
        >
          Compare refinance options again
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => onAction({ kind: 'openStrategy' })}
        accessibilityRole="button"
        style={{
          paddingVertical: 12,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.button,
          borderWidth: 1,
          borderColor: theme.colors.border,
          alignItems: 'center',
        }}
      >
        <Text
          style={{
            color: theme.colors.textPrimary,
            fontWeight: '600',
            fontSize: 15,
          }}
        >
          Open strategy to push more payment at this debt
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const RetrospectiveView: React.FC<{
  checkpoint: RefinanceCheckpoint;
  debtLabel: string;
  onAction: (a: RefinanceCheckpointCardAction) => void;
}> = ({ checkpoint, debtLabel, onAction }) => {
  const expected = checkpoint.expectedInterestSaved;
  return (
    <View>
      <Text
        style={{
          fontSize: 17,
          fontWeight: '700',
          color: theme.colors.textPrimary,
          marginBottom: 4,
        }}
      >
        How did the refinance on {debtLabel} go?
      </Text>
      <Text
        style={{
          ...theme.typography.body,
          color: theme.colors.textSecondary,
          lineHeight: 22,
          marginBottom: theme.spacing.md,
        }}
      >
        {expected != null && expected > 0
          ? `We modelled about ${formatMoney(expected)} of interest saved under a realistic scenario. Was the real outcome similar?`
          : 'A quick tick helps us calibrate future estimates for you.'}
      </Text>
      {/*
        Outcome taxonomy now explicit. Previously the retrospective asked a
        three-way question (better / as_expected / worse) and offered
        "Skip for now" as the escape hatch, which was used by *both* users
        who chose not to apply and users who applied but were declined.
        That ambiguity made suppression logic unsafe. The five concrete
        options below map cleanly to downstream behaviour:
          • better / as_expected → no suppression; card goes dormant.
          • worse                → suppresses re-promote for a year.
          • declined             → suppresses re-promote for 90 days.
          • did_not_apply        → no suppression; user may try later.
      */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(
          [
            { rating: 'better', label: 'Better than expected' },
            { rating: 'as_expected', label: 'About the same' },
            { rating: 'worse', label: 'Worse than expected' },
            { rating: 'declined', label: 'I was declined' },
            { rating: 'did_not_apply', label: "I didn't apply" },
          ] as const
        ).map((opt) => (
          <TouchableOpacity
            key={opt.rating}
            accessibilityRole="button"
            onPress={() =>
              onAction({
                kind: 'recordOutcome',
                outcome: { rating: opt.rating, capturedAt: Date.now() },
              })
            }
            style={{
              paddingVertical: 10,
              paddingHorizontal: 12,
              borderRadius: theme.radius.button,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surfaceMuted,
              marginRight: 8,
              marginBottom: 8,
            }}
          >
            <Text
              style={{
                color: theme.colors.textPrimary,
                fontWeight: '600',
              }}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};
