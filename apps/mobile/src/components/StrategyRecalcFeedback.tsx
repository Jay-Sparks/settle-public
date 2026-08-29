import React, { useEffect, useRef } from 'react';
import { Animated, Text, View } from 'react-native';
import { theme } from '../ui/theme';

type Props = {
  showUpdating: boolean;
  confirm: { message: string; token: number } | null;
  onConfirmFadeOutComplete?: () => void;
};

/**
 * Brief “Updating your plan…” plus auto-dismissing confirmation after recalc.
 */
export function StrategyRecalcFeedback({
  showUpdating,
  confirm,
  onConfirmFadeOutComplete,
}: Props) {
  const confirmOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!confirm) {
      confirmOpacity.setValue(0);
      return;
    }

    confirmOpacity.setValue(0);
    Animated.timing(confirmOpacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();

    const holdMs = 2600;
    const hide = Animated.timing(confirmOpacity, {
      toValue: 0,
      duration: 320,
      useNativeDriver: true,
    });

    const t = setTimeout(() => {
      hide.start(({ finished }) => {
        if (finished) onConfirmFadeOutComplete?.();
      });
    }, holdMs);

    return () => clearTimeout(t);
  }, [confirm, confirmOpacity, onConfirmFadeOutComplete]);

  if (!showUpdating && !confirm) return null;

  return (
    <View style={{ marginBottom: theme.spacing.sm }}>
      {showUpdating ? (
        <Text
          style={{
            fontSize: 12,
            color: theme.colors.textSecondary,
            fontWeight: '500',
            marginBottom: confirm ? theme.spacing.xs : 0,
          }}
        >
          Updating your plan…
        </Text>
      ) : null}
      {confirm ? (
        <Animated.View style={{ opacity: confirmOpacity }}>
          <Text
            style={{
              fontSize: 12,
              lineHeight: 17,
              color: theme.colors.secondary,
              fontWeight: '600',
            }}
          >
            {confirm.message}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}
