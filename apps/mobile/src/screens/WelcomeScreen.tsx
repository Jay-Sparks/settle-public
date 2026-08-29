import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { theme } from '../ui/theme';
import { ScreenSafeArea } from '../ui/ScreenSafeArea';
import { PrimaryButton } from '../ui/PrimaryButton';
import { LegalFooter } from '../components/LegalFooter';

type Props = {
  onContinue: () => void;
  /** Optional — returning users who already have an account. */
  onSignIn?: () => void;
};

export const WelcomeScreen: React.FC<Props> = ({ onContinue, onSignIn }) => {
  return (
    <ScreenSafeArea
      style={{
        justifyContent: 'space-between',
        paddingVertical: theme.spacing.md,
      }}
    >
      <View style={{ paddingTop: theme.spacing.lg }}>
        <Text
          style={{
            ...theme.typography.wordmark,
            color: theme.colors.primary,
          }}
        >
          {theme.brand.displayName.toUpperCase()}
        </Text>
        <Text
          style={{
            marginTop: theme.spacing.xs,
            fontSize: theme.typography.caption.fontSize,
            color: theme.colors.textSecondary,
            letterSpacing: 0.2,
          }}
        >
          {theme.brand.promise}
        </Text>
      </View>
      <View>
        <Text
          style={{
            ...theme.typography.headingLarge,
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.xs,
          }}
        >
          See a calmer path out of debt
        </Text>
        <Text
          style={{
            color: theme.colors.textSecondary,
            fontSize: theme.typography.body.fontSize,
            lineHeight: theme.typography.body.lineHeight,
            marginBottom: theme.spacing.sm,
          }}
        >
          Model your payoff in minutes — Settle shows scenarios based on numbers you enter, not a promise of an outcome.
        </Text>
        <Text
          style={{
            color: theme.colors.textMuted,
            fontSize: theme.typography.caption.fontSize,
            lineHeight: theme.typography.caption.lineHeight,
            marginBottom: theme.spacing.lg,
          }}
        >
          We use the numbers you share only to build your plan. We never move
          your money or sell your data.
        </Text>
        <PrimaryButton title="Get started" onPress={onContinue} />
        {onSignIn ? (
          <TouchableOpacity
            onPress={onSignIn}
            style={{ marginTop: theme.spacing.md, alignItems: 'center' }}
          >
            <Text style={{ color: theme.colors.primary, fontWeight: '600' }}>
              I already have an account
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <View>
        <Text
          style={{
            fontSize: theme.typography.caption.fontSize,
            color: theme.colors.textMuted,
            textAlign: 'center',
            marginBottom: theme.spacing.xs,
            lineHeight: theme.typography.caption.lineHeight,
          }}
        >
          You stay in control. We don’t move your money.
        </Text>
        <LegalFooter spacingTop={0} />
      </View>
    </ScreenSafeArea>
  );
};
