import React from 'react';
import { Text, View } from 'react-native';
import { theme } from '../ui/theme';
import { Card } from '../ui/Card';
import type { StrategySummaryPayload } from './strategySummary';

type Props = {
  summary: StrategySummaryPayload;
};

export const StrategySummarySection: React.FC<Props> = ({ summary }) => {
  return (
    <View style={{ marginBottom: theme.spacing.md }}>
      <Text
        style={{
          ...theme.typography.headingMedium,
          color: theme.colors.textPrimary,
          marginBottom: theme.spacing.xs,
        }}
      >
        Strategy summary
      </Text>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textMuted,
          marginBottom: theme.spacing.sm,
        }}
      >
        Based on your inputs — illustrative, not advice
      </Text>
      <Card
        style={{
          borderWidth: 2,
          borderColor: theme.colors.primary,
          backgroundColor: theme.colors.surface,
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
          {summary.headline}
        </Text>
        <Text
          style={{
            ...theme.typography.body,
            color: theme.colors.textSecondary,
            lineHeight: 22,
            marginBottom: theme.spacing.sm,
          }}
        >
          {summary.body}
        </Text>
        {summary.tradeOffs.map((line) => (
          <View
            key={line}
            style={{ flexDirection: 'row', marginBottom: 6, paddingRight: 8 }}
          >
            <Text style={{ color: theme.colors.textMuted, marginRight: 8 }}>
              •
            </Text>
            <Text
              style={{
                flex: 1,
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                lineHeight: 20,
              }}
            >
              {line}
            </Text>
          </View>
        ))}
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginTop: theme.spacing.sm,
          }}
        >
          Compare with other options below.
        </Text>
      </Card>
    </View>
  );
};
