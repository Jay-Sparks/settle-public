import React, { useEffect, useRef } from 'react';
import { Animated, Text } from 'react-native';
import type { CreditCardBalanceKind } from '@debtwise/core';
import { theme } from '../ui/theme';

/** User-facing line after picking a balance type (checkmark + assumption). */
export function balanceKindFeedbackMessage(kind: CreditCardBalanceKind): string {
  switch (kind) {
    case 'balance_transfer':
    case 'cash_transfer':
      return '✓ Assuming 0% promotional rate';
    case 'spending':
      return '✓ Assuming standard interest applies';
    case 'unknown':
    default:
      return '✓ Using estimated balance structure';
  }
}

type Props = {
  kind: CreditCardBalanceKind | null;
  /** Increment to re-run fade-in + auto-dismiss for the same `kind`. */
  replayKey: number;
  onFadeOutComplete?: () => void;
  /** Tighter spacing when nested in compact cards */
  compact?: boolean;
};

/**
 * Fades in below a selector, holds ~2.5s, fades out, then notifies parent.
 */
export function BalanceKindSelectionFeedback({
  kind,
  replayKey,
  onFadeOutComplete,
  compact,
}: Props) {
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (kind == null) {
      opacity.setValue(0);
      return;
    }

    opacity.setValue(0);
    const show = Animated.timing(opacity, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    });
    show.start();

    const holdMs = 2600;
    const hide = Animated.timing(opacity, {
      toValue: 0,
      duration: 340,
      useNativeDriver: true,
    });

    const t = setTimeout(() => {
      hide.start(({ finished }) => {
        if (finished) onFadeOutComplete?.();
      });
    }, holdMs);

    return () => {
      clearTimeout(t);
    };
  }, [kind, replayKey, opacity, onFadeOutComplete]);

  if (kind == null) return null;

  return (
    <Animated.View
      style={{
        opacity,
        marginTop: compact ? theme.spacing.xs : theme.spacing.sm,
      }}
    >
      <Text
        style={{
          fontSize: 12,
          lineHeight: 17,
          color: theme.colors.secondary,
          fontWeight: '500',
        }}
      >
        {balanceKindFeedbackMessage(kind)}
      </Text>
    </Animated.View>
  );
}
