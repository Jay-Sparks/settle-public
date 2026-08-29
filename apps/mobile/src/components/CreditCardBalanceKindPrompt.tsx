import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
} from 'react-native';
import type {
  CandidateDebt,
  CreditCardBalanceKind,
  MobileApiClient,
  PortfolioDashboardStats,
} from '@debtwise/core';
import { theme } from '../ui/theme';

/**
 * Credit-card balance-kind prompt.
 *
 * Product rationale:
 *   The split between "balance transfer (0% promo)" and "spending (standard
 *   APR)" materially changes the interest we model, the APR we quote, and
 *   which restructure scenarios apply. Without a concrete answer we are
 *   forced into a pessimistic assumption that systematically overstates
 *   savings or understates time-to-clear.
 *
 *   The previous version offered a "Not sure" pill that silently persisted
 *   `unknown` and let users move on without engaging. Because the prompt was
 *   also simply hidden once `unknown` was set in some flows, users could
 *   accidentally dismiss it for good and never see accurate numbers.
 *
 * This version:
 *   - Removes the silent "Not sure" pill — the two real options
 *     (balance transfer / spending) are the only persisting choices.
 *   - Adds an explicit "How do I tell?" expander that explains the
 *     difference in plain language and then pushes the user back to the
 *     two real options.
 *   - Renders a visible "needed for accurate APR" badge so the card reads
 *     as required input rather than a dismissible nudge.
 */

type Props = {
  debtId: string;
  /** Shown on Strategy when several cards need input */
  debtName?: string;
  userId: string;
  apiClient: MobileApiClient;
  onUpdated: (
    debts: CandidateDebt[],
    dashboard: PortfolioDashboardStats
  ) => void | Promise<void>;
  /** Fires after a successful save so parents can show confirmation + nudge charts. */
  onKindSaved?: (kind: CreditCardBalanceKind) => void;
  currentKind?: CreditCardBalanceKind;
  compact?: boolean;
};

const REAL_OPTIONS: {
  kind: Extract<CreditCardBalanceKind, 'balance_transfer' | 'spending'>;
  label: string;
  helperLine: string;
}[] = [
  {
    kind: 'balance_transfer',
    label: 'Balance transfer',
    helperLine:
      'Moved from another card, often on a 0% promo for a set number of months.',
  },
  {
    kind: 'spending',
    label: 'Everyday spending',
    helperLine:
      'Built up from purchases on this card, at its standard purchase APR.',
  },
];

export function CreditCardBalanceKindPrompt({
  debtId,
  debtName,
  userId,
  apiClient,
  onUpdated,
  onKindSaved,
  currentKind,
  compact,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // All hooks must run unconditionally — the early return below is only safe
  // because it comes _after_ every hook call. An earlier version put
  // `useCallback` after `if (!unclear) return null;` which changed the hook
  // count on the render when the user resolved the prompt, producing
  // "Rendered more/fewer hooks than during the previous render." in strict
  // mode.
  const onPick = useCallback(
    async (kind: CreditCardBalanceKind) => {
      setBusy(true);
      try {
        const res = await apiClient.updatePortfolioDebt(userId, {
          debtId,
          creditCardBalanceKind: kind,
        });
        await onUpdated(res.debts, res.dashboard);
        onKindSaved?.(kind);
      } finally {
        setBusy(false);
      }
    },
    [apiClient, debtId, onKindSaved, onUpdated, userId]
  );

  const unclear =
    currentKind === undefined ||
    currentKind === null ||
    currentKind === 'unknown';
  if (!unclear) return null;

  const mt = compact ? theme.spacing.sm : theme.spacing.md;

  return (
    <View
      accessible
      accessibilityLabel={`Input needed: what kind of balance is on ${
        debtName ?? 'this credit card'
      }`}
      style={{
        marginTop: mt,
        padding: theme.spacing.md,
        borderRadius: theme.radius.card,
        backgroundColor: theme.colors.surfaceMuted,
        borderWidth: 1,
        borderColor: theme.colors.border,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 6,
        }}
      >
        <Text
          style={{
            ...theme.typography.caption,
            fontWeight: '700',
            color: theme.colors.textPrimary,
          }}
        >
          Needed for accurate APR
        </Text>
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: '#FEF3C7',
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: '700',
              color: '#92400E',
              letterSpacing: 0.3,
            }}
          >
            INPUT
          </Text>
        </View>
      </View>
      {debtName ? (
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            marginBottom: theme.spacing.xs,
          }}
          numberOfLines={1}
        >
          {debtName}
        </Text>
      ) : null}
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textSecondary,
          marginBottom: theme.spacing.sm,
        }}
      >
        Is this balance mostly from:
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {REAL_OPTIONS.map((o) => (
          <Pressable
            key={o.kind}
            onPress={() => void onPick(o.kind)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            style={({ pressed }) => ({
              paddingVertical: 10,
              paddingHorizontal: 14,
              borderRadius: theme.radius.chip,
              backgroundColor: pressed
                ? theme.colors.surfaceMuted
                : theme.colors.surface,
              borderWidth: 1,
              borderColor: theme.colors.border,
              opacity: busy ? 0.5 : 1,
            })}
          >
            <Text
              style={{
                fontSize: 14,
                fontWeight: '600',
                color: theme.colors.textPrimary,
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        onPress={() => setHelpOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={
          helpOpen ? 'Hide explanation' : 'How do I tell which kind this is?'
        }
        style={{ marginTop: theme.spacing.sm }}
      >
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.primary,
            fontWeight: '600',
          }}
        >
          {helpOpen ? 'Hide explanation' : 'I don’t know — how do I tell?'}
        </Text>
      </Pressable>
      {helpOpen ? (
        <View style={{ marginTop: theme.spacing.sm, gap: 6 }}>
          {REAL_OPTIONS.map((o) => (
            <View key={`help-${o.kind}`}>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textPrimary,
                  fontWeight: '700',
                }}
              >
                {o.label}
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  lineHeight: 18,
                }}
              >
                {o.helperLine}
              </Text>
            </View>
          ))}
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
              lineHeight: 18,
              marginTop: 4,
            }}
          >
            If some of both, pick whichever accounts for the larger part — you
            can change it later in debt details.
          </Text>
        </View>
      ) : null}
      {busy ? (
        <ActivityIndicator
          style={{ marginTop: theme.spacing.sm }}
          color={theme.colors.primary}
        />
      ) : null}
    </View>
  );
}
