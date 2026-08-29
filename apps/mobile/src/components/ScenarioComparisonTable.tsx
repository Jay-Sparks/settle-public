import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { MultiScenarioCard } from '@debtwise/core';
import { theme } from '../ui/theme';
import { Card } from '../ui/Card';

/**
 * ScenarioComparisonTable — power-user "side-by-side" affordance.
 *
 * Panel-review trade-off #4 noted that the single-slot NextStep card +
 * stacked ScenarioResultCard list made it hard for advanced users to weigh
 * two or three scenarios at a glance. This component reveals a compact,
 * horizontally-scrollable matrix of the key decision metrics — payoff date,
 * time saved, interest saved, typical monthly outflow, confidence — without
 * displacing the primary single-choice UX.
 *
 * It is opt-in: the Strategy screen renders it behind a "Compare side-by-side"
 * toggle, so casual users never see it. All copy mirrors wording already used
 * on {@link ScenarioResultCard} so the two views stay synchronised.
 */

type Props = {
  baseline: MultiScenarioCard;
  scenarios: MultiScenarioCard[];
  scenarioDisplayLabel: (id: MultiScenarioCard['id']) => string;
  selectedScenarioId: MultiScenarioCard['id'] | null;
  onSelectScenario?: (id: MultiScenarioCard['id']) => void;
};

function formatGBP(value: number): string {
  const abs = Math.abs(value);
  const formatted = abs >= 1000 ? abs.toFixed(0) : abs.toFixed(2);
  return `${value < 0 ? '-' : ''}£${formatted}`;
}

function formatMonths(months: number): string {
  if (!Number.isFinite(months) || months <= 0) return '—';
  if (months < 12) return `${months} mo`;
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (rem === 0) return `${years}y`;
  return `${years}y ${rem}m`;
}

function formatPayoffDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    year: 'numeric',
  });
}

function confidencePillColor(level: MultiScenarioCard['confidenceLevel']): {
  bg: string;
  fg: string;
} {
  if (level === 'high') return { bg: '#DCFCE7', fg: '#166534' };
  if (level === 'medium') return { bg: '#FEF3C7', fg: '#92400E' };
  return { bg: '#FEE2E2', fg: '#991B1B' };
}

const COLUMN_WIDTH = 168;
const LABEL_COLUMN_WIDTH = 132;

export const ScenarioComparisonTable: React.FC<Props> = ({
  baseline,
  scenarios,
  scenarioDisplayLabel,
  selectedScenarioId,
  onSelectScenario,
}) => {
  const columns: MultiScenarioCard[] = [baseline, ...scenarios];

  const rows: Array<{
    label: string;
    render: (c: MultiScenarioCard, isBaseline: boolean) => React.ReactNode;
  }> = [
    {
      label: 'Debt-free by',
      render: (c) => (
        <Text
          style={{
            ...theme.typography.body,
            color: theme.colors.textPrimary,
            fontWeight: '700',
          }}
        >
          {formatPayoffDate(c.metrics.payoffDate)}
        </Text>
      ),
    },
    {
      label: 'Time saved',
      render: (c, isBaseline) => (
        <Text
          style={{
            ...theme.typography.body,
            color: isBaseline
              ? theme.colors.textMuted
              : theme.colors.textPrimary,
          }}
        >
          {isBaseline ? '—' : formatMonths(c.metrics.timeSavedMonths)}
        </Text>
      ),
    },
    {
      label: 'Interest saved',
      render: (c, isBaseline) => (
        <Text
          style={{
            ...theme.typography.body,
            color: isBaseline
              ? theme.colors.textMuted
              : c.metrics.interestSaved > 0
                ? theme.colors.primary
                : theme.colors.textPrimary,
            fontWeight: '700',
          }}
        >
          {isBaseline ? '—' : formatGBP(c.metrics.interestSaved)}
        </Text>
      ),
    },
    {
      label: 'Typical £/mo',
      render: (c) => (
        <Text
          style={{
            ...theme.typography.body,
            color: theme.colors.textPrimary,
          }}
        >
          {c.metrics.monthlyPayment != null
            ? `~${formatGBP(c.metrics.monthlyPayment)}`
            : '—'}
        </Text>
      ),
    },
    {
      label: 'Total interest + fees',
      render: (c) => {
        const totalFees = c.metrics.transferFeesTotal ?? 0;
        const total = c.metrics.totalInterest + totalFees;
        return (
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textPrimary,
            }}
          >
            {formatGBP(total)}
          </Text>
        );
      },
    },
    {
      label: 'Confidence',
      render: (c, isBaseline) => {
        if (isBaseline) {
          return (
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
              }}
            >
              n/a
            </Text>
          );
        }
        const pill = confidencePillColor(c.confidenceLevel);
        return (
          <View
            style={{
              alignSelf: 'flex-start',
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: 999,
              backgroundColor: pill.bg,
            }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: pill.fg,
                fontWeight: '700',
                textTransform: 'capitalize',
              }}
            >
              {c.confidenceLevel}
            </Text>
          </View>
        );
      },
    },
  ];

  return (
    <Card
      style={{
        padding: 0,
        marginBottom: theme.spacing.md,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        }}
      >
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            fontWeight: '700',
            textTransform: 'uppercase',
            letterSpacing: 0.5,
            marginBottom: 4,
          }}
        >
          Side-by-side
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            lineHeight: 18,
          }}
        >
          Same model, stacked across every scenario. Scroll horizontally to
          compare — tap a column header to switch scenario.
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        contentContainerStyle={{ paddingBottom: theme.spacing.xs }}
      >
        <View>
          <View
            style={{
              flexDirection: 'row',
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
              backgroundColor: theme.colors.surfaceMuted,
            }}
          >
            <View
              style={{
                width: LABEL_COLUMN_WIDTH,
                paddingHorizontal: theme.spacing.md,
                paddingVertical: 10,
              }}
            />
            {columns.map((c) => {
              const isBaseline = c.id === baseline.id;
              const isSelected = !isBaseline && selectedScenarioId === c.id;
              const label = scenarioDisplayLabel(c.id);
              const headerContent = (
                <View
                  style={{
                    width: COLUMN_WIDTH,
                    paddingHorizontal: 10,
                    paddingVertical: 10,
                    borderLeftWidth: 1,
                    borderLeftColor: theme.colors.border,
                    backgroundColor: isSelected
                      ? theme.colors.tintPrimary
                      : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: isBaseline
                        ? theme.colors.textMuted
                        : theme.colors.textPrimary,
                      fontWeight: '700',
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                    }}
                    numberOfLines={2}
                  >
                    {label}
                  </Text>
                </View>
              );
              if (isBaseline || !onSelectScenario) {
                return <View key={c.id}>{headerContent}</View>;
              }
              return (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`Select ${label}`}
                  onPress={() => onSelectScenario(c.id)}
                >
                  {headerContent}
                </Pressable>
              );
            })}
          </View>

          {rows.map((row, idx) => (
            <View
              key={row.label}
              style={{
                flexDirection: 'row',
                borderBottomWidth: idx === rows.length - 1 ? 0 : 1,
                borderBottomColor: theme.colors.border,
              }}
            >
              <View
                style={{
                  width: LABEL_COLUMN_WIDTH,
                  paddingHorizontal: theme.spacing.md,
                  paddingVertical: 12,
                }}
              >
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    fontWeight: '600',
                  }}
                >
                  {row.label}
                </Text>
              </View>
              {columns.map((c) => {
                const isBaseline = c.id === baseline.id;
                const isSelected = !isBaseline && selectedScenarioId === c.id;
                return (
                  <View
                    key={`${row.label}:${c.id}`}
                    style={{
                      width: COLUMN_WIDTH,
                      paddingHorizontal: 10,
                      paddingVertical: 12,
                      borderLeftWidth: 1,
                      borderLeftColor: theme.colors.border,
                      backgroundColor: isSelected
                        ? theme.colors.tintPrimary
                        : 'transparent',
                    }}
                  >
                    {row.render(c, isBaseline)}
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    </Card>
  );
};
