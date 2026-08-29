import React from 'react';
import { Text, View } from 'react-native';
import type { SavingsRangeResult } from '@debtwise/core';
import { theme } from '../ui/theme';
import { TermTooltip } from '../ui/TermTooltip';

/**
 * SavingsRangeStrip — UI surface for the unified `deriveSavingsRange` result.
 *
 * Accepts the discriminated `SavingsRangeResult` directly so that screens can
 * never accidentally render a fabricated range. The component renders three
 * distinct shapes, one per result kind:
 *   - 'range'        → three buckets (best / realistic / stress)
 *   - 'point'        → a single modelled number with a required caveat line
 *   - 'unavailable'  → a muted explanatory line
 *
 * This replaces the previous `{ best, realistic, stress }` prop surface which
 * allowed upstream callers to pass multiplied-constant fakes.
 */

type Props = {
  result: SavingsRangeResult;
};

function fmtMoney(n: number): string {
  const safe = Math.max(0, Math.round(n));
  return `£${safe.toLocaleString('en-GB')}`;
}

export const SavingsRangeStrip: React.FC<Props> = ({ result }) => {
  if (result.kind === 'unavailable') {
    return (
      <View
        style={{
          backgroundColor: theme.colors.surfaceMuted,
          borderRadius: theme.radius.card,
          padding: theme.spacing.sm,
        }}
      >
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            lineHeight: 18,
          }}
        >
          {result.message}
        </Text>
      </View>
    );
  }

  if (result.kind === 'point') {
    return (
      <View
        style={{
          backgroundColor: theme.colors.surfaceMuted,
          borderRadius: theme.radius.card,
          padding: theme.spacing.sm,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: 4,
          }}
        >
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
              fontWeight: '700',
              textTransform: 'uppercase',
              letterSpacing: 0.5,
              marginRight: 6,
            }}
          >
            Modelled interest saved
          </Text>
          <TermTooltip term="interestSaved" />
        </View>
        <Text
          style={{
            fontSize: 22,
            fontWeight: '700',
            color: theme.colors.textPrimary,
          }}
        >
          {fmtMoney(result.value)}
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginTop: 4,
            lineHeight: 18,
          }}
        >
          {result.caveat}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={{
        backgroundColor: theme.colors.surfaceMuted,
        borderRadius: theme.radius.card,
        padding: theme.spacing.sm,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginBottom: theme.spacing.xs,
        }}
      >
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            fontWeight: '700',
            textTransform: 'uppercase',
            letterSpacing: 0.5,
            marginRight: 6,
          }}
        >
          Modelled interest saved
        </Text>
        <TermTooltip term="interestSaved" />
      </View>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        <Bucket
          label={result.best.label}
          value={fmtMoney(result.best.value)}
          emphasis={false}
        />
        <Divider />
        <Bucket
          label={result.realistic.label}
          value={fmtMoney(result.realistic.value)}
          emphasis
        />
        <Divider />
        <Bucket
          label={result.stress.label}
          value={fmtMoney(result.stress.value)}
          emphasis={false}
        />
      </View>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textMuted,
          marginTop: theme.spacing.xs,
          lineHeight: 18,
        }}
      >
        {result.footnote}
      </Text>
    </View>
  );
};

const Bucket: React.FC<{
  label: string;
  value: string;
  emphasis: boolean;
}> = ({ label, value, emphasis }) => (
  <View style={{ flex: 1, alignItems: 'center' }}>
    <Text
      style={{
        ...theme.typography.caption,
        color: theme.colors.textMuted,
        marginBottom: 2,
      }}
    >
      {label}
    </Text>
    <Text
      style={{
        fontSize: emphasis ? 20 : 18,
        fontWeight: '700',
        color: emphasis ? theme.colors.textPrimary : theme.colors.textSecondary,
      }}
    >
      {value}
    </Text>
  </View>
);

const Divider: React.FC = () => (
  <View
    style={{
      width: 1,
      backgroundColor: theme.colors.border,
      marginHorizontal: theme.spacing.xs,
      alignSelf: 'stretch',
    }}
  />
);
