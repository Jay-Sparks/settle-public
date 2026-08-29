import React from 'react';
import { Text, View } from 'react-native';
import { theme } from '../ui/theme';

export type BarRow = {
  id: string;
  label: string;
  months: number;
  totalInterest: number;
  timeSavedMonths: number;
  interestSaved: number;
  isBaseline?: boolean;
  isSelected?: boolean;
};

type Props = {
  rows: BarRow[];
  baselineMonths: number;
  baselineInterest: number;
  maxMonths: number;
  maxInterest: number;
};

function formatMoney(n: number): string {
  if (n >= 1000) return `£${(n / 1000).toFixed(1)}k`;
  return `£${Math.round(n)}`;
}

export const ComparisonBars: React.FC<Props> = ({
  rows,
  baselineMonths,
  baselineInterest,
  maxMonths,
  maxInterest,
}) => {
  const denomM = Math.max(maxMonths, 1);
  const denomI = Math.max(maxInterest, 1);

  return (
    <View>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textSecondary,
          marginBottom: theme.spacing.sm,
        }}
      >
        Compared to baseline ({baselineMonths} mo, {formatMoney(baselineInterest)} interest)
      </Text>
      {rows.map((r) => {
        const pctM = Math.max(6, (r.months / denomM) * 100);
        const pctI = Math.max(6, (r.totalInterest / denomI) * 100);
        const barColor = r.isBaseline
          ? theme.colors.textMuted
          : r.isSelected
            ? theme.colors.primary
            : theme.colors.secondary;
        const barOpacity = r.isBaseline ? 0.7 : 1;
        return (
          <View
            key={r.id}
            style={{
              marginBottom: theme.spacing.md,
            }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textPrimary,
                marginBottom: 4,
                fontWeight: r.isSelected ? '600' : '400',
              }}
              numberOfLines={1}
            >
              {r.label}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    fontSize: 10,
                    color: theme.colors.textMuted,
                    marginBottom: 2,
                  }}
                >
                  Months
                </Text>
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: theme.colors.border,
                    overflow: 'hidden',
                  }}
                >
                  <View
                    style={{
                      width: `${pctM}%`,
                      height: '100%',
                      borderRadius: 4,
                      backgroundColor: barColor,
                      opacity: barOpacity,
                    }}
                  />
                </View>
                <Text
                  style={{
                    fontSize: 10,
                    color: theme.colors.textMuted,
                    marginTop: 2,
                  }}
                >
                  {r.months} mo
                  {!r.isBaseline && r.timeSavedMonths !== 0
                    ? r.timeSavedMonths > 0
                      ? ` (${r.timeSavedMonths} sooner)`
                      : ` (+${Math.abs(r.timeSavedMonths)} longer)`
                    : ''}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    fontSize: 10,
                    color: theme.colors.textMuted,
                    marginBottom: 2,
                  }}
                >
                  Interest
                </Text>
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: theme.colors.border,
                    overflow: 'hidden',
                  }}
                >
                  <View
                    style={{
                      width: `${pctI}%`,
                      height: '100%',
                      borderRadius: 4,
                      backgroundColor: barColor,
                      opacity: barOpacity,
                    }}
                  />
                </View>
                <Text
                  style={{
                    fontSize: 10,
                    color: theme.colors.textMuted,
                    marginTop: 2,
                  }}
                >
                  {formatMoney(r.totalInterest)}
                  {!r.isBaseline && Math.abs(r.interestSaved) > 0.5
                    ? r.interestSaved > 0
                      ? ` (save £${Math.round(r.interestSaved)})`
                      : ` (+£${Math.round(-r.interestSaved)})`
                    : ''}
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
};
