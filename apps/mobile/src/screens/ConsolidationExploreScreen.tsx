import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { amortizingMonthlyPayment } from '@debtwise/core';
import type { CandidateDebt } from '@debtwise/core';
import { theme } from '../ui/theme';
import { ScreenSafeArea } from '../ui/ScreenSafeArea';
import { Card } from '../ui/Card';
import {
  COMMISSION_DISCLOSURE,
  CONSOLIDATION_SCENARIO_INTRO,
  SCENARIOS_NOT_ADVICE_SHORT,
} from '../copy/productPositioning';
import { sanitiseMoneyInput } from '../debt/detectedDebt';
import { featureFlags } from '../config/featureFlags';

type Props = {
  debts: CandidateDebt[];
};

/** Demo-only provider rows — replace with live integrations when available. */
const DEMO_PROVIDERS = [
  {
    id: 'a',
    name: 'Example Lender A',
    blurb: 'Unsecured personal loans — illustrative only.',
  },
  {
    id: 'b',
    name: 'Example Lender B',
    blurb: 'Debt consolidation — illustrative only.',
  },
  {
    id: 'c',
    name: 'Example Lender C',
    blurb: 'Refinance options — illustrative only.',
  },
];

const fieldStyle = {
  ...theme.field,
  fontSize: theme.typography.body.fontSize,
  color: theme.colors.textPrimary,
  marginBottom: theme.spacing.sm,
} as const;

export const ConsolidationExploreScreen: React.FC<Props> = ({ debts }) => {
  const [hypoApr, setHypoApr] = useState('9');
  const [termStr, setTermStr] = useState('60');

  const totals = useMemo(() => {
    const totalBalance = debts.reduce((s, d) => s + Math.max(0, d.balance), 0);
    const minMonthly = debts.reduce(
      (s, d) => s + Math.max(0, d.minimumPayment),
      0
    );
    return { totalBalance, minMonthly };
  }, [debts]);

  const illustration = useMemo(() => {
    const apr = Math.min(100, Math.max(0, parseFloat(hypoApr) || 0));
    const term = Math.max(1, Math.floor(parseFloat(termStr) || 0) || 60);
    const p = totals.totalBalance;
    if (p <= 0) return null;
    const level = amortizingMonthlyPayment(p, apr, term);
    return { apr, term, level };
  }, [hypoApr, termStr, totals.totalBalance]);

  return (
    <ScreenSafeArea style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={{
          paddingVertical: theme.spacing.md,
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xl,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginBottom: theme.spacing.md,
            lineHeight: 20,
          }}
        >
          {CONSOLIDATION_SCENARIO_INTRO}
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            marginBottom: theme.spacing.lg,
          }}
        >
          {SCENARIOS_NOT_ADVICE_SHORT}
        </Text>

        {totals.totalBalance <= 0 ? (
          <Card style={{ marginBottom: theme.spacing.md }}>
            <Text style={{ ...theme.typography.body, color: theme.colors.textSecondary }}>
              Add debts with balances from the dashboard to see a consolidation
              illustration here.
            </Text>
          </Card>
        ) : (
          <>
            <Text
              style={{
                ...theme.typography.headingMedium,
                color: theme.colors.textPrimary,
                marginBottom: theme.spacing.sm,
              }}
            >
              Your portfolio (inputs)
            </Text>
            <Card style={{ marginBottom: theme.spacing.md }}>
              <Text style={{ ...theme.typography.body, color: theme.colors.textPrimary }}>
                Total balance (model): £{totals.totalBalance.toFixed(2)}
              </Text>
              <Text
                style={{
                  ...theme.typography.body,
                  color: theme.colors.textSecondary,
                  marginTop: 8,
                }}
              >
                Sum of minimum payments: £{totals.minMonthly.toFixed(2)}/month
              </Text>
            </Card>

            <Text
              style={{
                ...theme.typography.headingMedium,
                color: theme.colors.textPrimary,
                marginBottom: theme.spacing.sm,
              }}
            >
              What-if: one new loan for the total
            </Text>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                marginBottom: theme.spacing.sm,
                lineHeight: 20,
              }}
            >
              Adjust the rate and term to explore a simple level-payment
              illustration — not an offer of credit.
            </Text>
            <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
              Hypothetical APR (%)
            </Text>
            <TextInput
              value={hypoApr}
              onChangeText={(t) => setHypoApr(sanitiseMoneyInput(t))}
              keyboardType="decimal-pad"
              style={fieldStyle}
              placeholder="e.g. 9"
              placeholderTextColor={theme.colors.textMuted}
            />
            <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
              Term (months)
            </Text>
            <TextInput
              value={termStr}
              onChangeText={(t) => setTermStr(t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              style={fieldStyle}
              placeholder="e.g. 60"
              placeholderTextColor={theme.colors.textMuted}
            />

            {illustration ? (
              <Card
                style={{
                  marginBottom: theme.spacing.md,
                  backgroundColor: theme.colors.tintPrimary,
                }}
              >
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: '700',
                    color: theme.colors.textPrimary,
                    marginBottom: theme.spacing.sm,
                  }}
                >
                  Illustrative single payment
                </Text>
                <Text style={{ ...theme.typography.body, color: theme.colors.textPrimary }}>
                  About £{illustration.level.toFixed(2)}/month over{' '}
                  {illustration.term} months at {illustration.apr.toFixed(1)}% APR
                  (same formula as elsewhere in the app).
                </Text>
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textSecondary,
                    marginTop: theme.spacing.sm,
                    lineHeight: 20,
                  }}
                >
                  vs sum of current minimums £{totals.minMonthly.toFixed(2)}/month.
                  Consolidation can lower monthly outflow or raise it; total interest
                  depends on rate, term, and fees — check any offer carefully.
                </Text>
              </Card>
            ) : null}
          </>
        )}

        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.sm,
            marginTop: theme.spacing.sm,
          }}
        >
          Browse providers (demo)
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginBottom: theme.spacing.md,
            lineHeight: 20,
          }}
        >
          When live, you would compare real products here. Tapping a partner may earn
          Settle a commission — see below.
        </Text>

        {/*
         * "Example Lender" rows are illustrative only. In production builds
         * they are hidden behind the `showConsolidationDemoProviders` flag
         * so users never mistake them for real offers (a Consumer Duty
         * concern). An empty-state card replaces them instead.
         */}
        {featureFlags.showConsolidationDemoProviders ? (
          DEMO_PROVIDERS.map((p) => (
            <Card key={p.id} style={{ marginBottom: theme.spacing.sm }}>
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                  marginBottom: 4,
                }}
              >
                {p.name}
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  marginBottom: theme.spacing.sm,
                }}
              >
                {p.blurb}
              </Text>
              <TouchableOpacity
                disabled
                style={{
                  alignSelf: 'flex-start',
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: theme.radius.button,
                  backgroundColor: theme.colors.surfaceMuted,
                }}
              >
                <Text
                  style={{
                    color: theme.colors.textMuted,
                    fontWeight: '600',
                  }}
                >
                  View provider (demo)
                </Text>
              </TouchableOpacity>
            </Card>
          ))
        ) : (
          <Card
            style={{
              marginBottom: theme.spacing.sm,
              paddingVertical: theme.spacing.md,
            }}
          >
            <Text
              style={{
                fontSize: 15,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                marginBottom: 4,
              }}
            >
              Product comparison coming soon
            </Text>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                lineHeight: 20,
              }}
            >
              We’ll surface real lenders here once FCA-authorised partners are
              connected. The numbers above are your own model — no product is
              being recommended and nothing here is an application.
            </Text>
          </Card>
        )}

        <Card
          style={{
            marginTop: theme.spacing.md,
            backgroundColor: theme.colors.accent,
          }}
        >
          <Text
            style={{
              fontSize: 15,
              fontWeight: '700',
              color: theme.colors.textPrimary,
              marginBottom: theme.spacing.sm,
            }}
          >
            Commercial disclosure
          </Text>
          <Text style={{ color: theme.colors.textSecondary, lineHeight: 22 }}>
            {COMMISSION_DISCLOSURE}
          </Text>
        </Card>
      </ScrollView>
    </ScreenSafeArea>
  );
};
