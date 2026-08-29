import React, { useMemo } from 'react';
import {
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  detectPrimaryDebtOpportunity,
  effectiveAprForDebt,
  type CandidateDebt,
  type Debt,
  type MobileApiClient,
  type Opportunity,
  type PortfolioDashboardStats,
} from '@debtwise/core';
import { debtCardTitle, debtTypeLabel } from '../debt/debtCardTitle';
import { useRoundupData } from '../hooks/useRoundupData';
import { useStrategyExtraMonthly } from '../hooks/useStrategyExtraMonthly';
import { theme } from '../ui/theme';
import { ScreenSafeArea } from '../ui/ScreenSafeArea';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';

const TYPE_ORDER: CandidateDebt['type'][] = [
  'credit_card',
  'loan',
  'bnpl',
];

function portfolioDebtsToEngine(debts: CandidateDebt[]): Debt[] {
  return debts.map((d) => ({
    id: d.id,
    name: d.name,
    balance: d.balance,
    apr: d.apr,
    minimumPayment: d.minimumPayment,
    type: d.type,
    remainingTermMonths: d.remainingTermMonths,
    interestFreeUntil: d.interestFreeUntil,
    promotionalApr: d.promotionalApr,
    standardApr: d.standardApr,
    overpaymentAllowed: d.overpaymentAllowed,
    overpaymentEffect: d.overpaymentEffect,
    overpaymentFeePercent: d.overpaymentFeePercent,
    earlyRepaymentCharge: d.earlyRepaymentCharge,
    balanceTransferFeePercent: d.balanceTransferFeePercent,
    minimumPaymentPercent: d.minimumPaymentPercent,
    balanceTransferPromoMonths: d.balanceTransferPromoMonths,
    balanceTransferDurationMonths: d.balanceTransferDurationMonths,
    creditCardBalanceKind: d.creditCardBalanceKind,
  }));
}

function sectionHeading(type: CandidateDebt['type']): string {
  if (type === 'credit_card') return 'Credit cards';
  if (type === 'bnpl') return 'Buy now, pay later';
  return 'Loans';
}

function weightedAverageApr(
  debts: CandidateDebt[],
  asOf: Date
): number | null {
  let sum = 0;
  let weight = 0;
  for (const d of debts) {
    const b = Math.max(0, d.balance);
    if (b <= 0) continue;
    sum += b * effectiveAprForDebt(d, asOf);
    weight += b;
  }
  if (weight <= 0) return null;
  return sum / weight;
}

function opportunityIsWorthSurfacing(opp: Opportunity | null): boolean {
  if (!opp) return false;
  return opp.interestSaved >= 180 || opp.monthsSaved >= 6;
}

type PortfolioInsight = {
  id: string;
  title: string;
  detail: string;
};

function buildPortfolioInsights(
  portfolioDebts: CandidateDebt[],
  asOf: Date,
  roundupsMonthly: number,
  strategyExtraMonthly: number,
  opportunity: Opportunity | null
): PortfolioInsight[] {
  const out: PortfolioInsight[] = [];
  const now = asOf.getTime();

  const promoCards = portfolioDebts.filter((d) => {
    if (d.type !== 'credit_card' || !d.interestFreeUntil?.trim()) return false;
    const u = new Date(d.interestFreeUntil);
    return !Number.isNaN(u.getTime()) && u.getTime() > now;
  });
  if (promoCards.length > 0) {
    const soonest = [...promoCards].sort(
      (a, b) =>
        new Date(a.interestFreeUntil!).getTime() -
        new Date(b.interestFreeUntil!).getTime()
    )[0]!;
    const end = new Date(soonest.interestFreeUntil!);
    const dateStr = end.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    out.push({
      id: 'promo',
      title: '0% or intro rate',
      detail:
        promoCards.length === 1
          ? `Intro rate on ${soonest.name} ends ${dateStr}.`
          : `Next intro ends ${dateStr} (${soonest.name}).`,
    });
  }

  const extra = roundupsMonthly + strategyExtraMonthly;
  if (extra > 0 && portfolioDebts.some((d) => d.balance > 0)) {
    out.push({
      id: 'accelerate',
      title: 'Extra toward debt',
      detail: `About £${Math.round(extra)}/mo from roundups and recurring extra (Strategy) can accelerate your payoff in the Plan tab model.`,
    });
  }

  if (opportunityIsWorthSurfacing(opportunity)) {
    out.push({
      id: 'optimize',
      title: 'Optimization',
      detail:
        'Refinance or balance-transfer ideas may be worth a look — check the Strategy tab.',
    });
  }

  return out.slice(0, 4);
}

type Props = {
  userId: string | null;
  apiClient: MobileApiClient | null;
  portfolioDebts: CandidateDebt[];
  portfolioDashboard: PortfolioDashboardStats | null;
  onOpenDebt: (debt: CandidateDebt) => void;
  onOpenRoundupsModule: () => void;
  showBankFeatures?: boolean;
  onAddDebt: () => void;
};

export const DebtsScreen: React.FC<Props> = ({
  userId,
  apiClient,
  portfolioDebts,
  portfolioDashboard,
  onOpenDebt,
  onOpenRoundupsModule,
  showBankFeatures = true,
  onAddDebt,
}) => {
  const navigation = useNavigation();
  const asOf = useMemo(() => new Date(), []);

  const { roundupsMonthly, summary: roundupSummary } = useRoundupData(
    userId,
    apiClient
  );
  const { extraMonthly: strategyExtraMonthly } = useStrategyExtraMonthly();

  const openStrategyTab = () => {
    const tab = navigation.getParent();
    if (tab) {
      tab.navigate('Strategy' as never);
    }
  };

  const grouped = useMemo(() => {
    const map = new Map<CandidateDebt['type'], CandidateDebt[]>();
    for (const t of TYPE_ORDER) map.set(t, []);
    for (const d of portfolioDebts) {
      const list = map.get(d.type) ?? [];
      list.push(d);
      map.set(d.type, list);
    }
    return map;
  }, [portfolioDebts]);

  const engineDebts = useMemo(
    () => portfolioDebtsToEngine(portfolioDebts),
    [portfolioDebts]
  );

  const primaryOpportunity = useMemo(
    () =>
      engineDebts.length === 0
        ? null
        : detectPrimaryDebtOpportunity({
            debts: engineDebts,
            strategyGoal: 'reduce_time',
          }),
    [engineDebts]
  );

  const insights = useMemo(
    () =>
      portfolioDebts.length === 0
        ? []
        : buildPortfolioInsights(
            portfolioDebts,
            asOf,
            roundupsMonthly,
            strategyExtraMonthly,
            primaryOpportunity
          ),
    [
      portfolioDebts,
      asOf,
      roundupsMonthly,
      strategyExtraMonthly,
      primaryOpportunity,
    ]
  );

  const totalBalance = useMemo(() => {
    if (portfolioDashboard?.totalDebtOutstanding != null) {
      return portfolioDashboard.totalDebtOutstanding;
    }
    if (portfolioDebts.length === 0) return null;
    return portfolioDebts.reduce((s, d) => s + Math.max(0, d.balance), 0);
  }, [portfolioDashboard, portfolioDebts]);

  const debtCount = portfolioDebts.length;

  const balancesByBucket = useMemo(() => {
    let cards = 0;
    let loans = 0;
    for (const d of portfolioDebts) {
      const b = Math.max(0, d.balance);
      if (d.type === 'credit_card') cards += b;
      else loans += b;
    }
    const total = cards + loans;
    return { cards, loans, total };
  }, [portfolioDebts]);

  const avgAprDisplay = useMemo(() => {
    if (portfolioDashboard?.averageAprPercent != null) {
      return portfolioDashboard.averageAprPercent;
    }
    return weightedAverageApr(portfolioDebts, asOf);
  }, [portfolioDashboard, portfolioDebts, asOf]);

  const highestCostDebt = useMemo(() => {
    let best: CandidateDebt | null = null;
    let bestApr = -1;
    for (const d of portfolioDebts) {
      if (d.balance <= 0) continue;
      const eff = effectiveAprForDebt(d, asOf);
      if (eff > bestApr) {
        bestApr = eff;
        best = d;
      }
    }
    return best && bestApr >= 0 ? { debt: best, apr: bestApr } : null;
  }, [portfolioDebts, asOf]);

  const zeroPctPresent = useMemo(() => {
    const now = Date.now();
    return portfolioDebts.some((d) => {
      if (d.type !== 'credit_card' || !d.interestFreeUntil?.trim())
        return false;
      const u = new Date(d.interestFreeUntil);
      return !Number.isNaN(u.getTime()) && u.getTime() > now;
    });
  }, [portfolioDebts]);

  const cardPct =
    balancesByBucket.total > 0
      ? Math.round((balancesByBucket.cards / balancesByBucket.total) * 100)
      : 0;
  const loanPct =
    balancesByBucket.total > 0
      ? Math.round((balancesByBucket.loans / balancesByBucket.total) * 100)
      : 0;

  const chipTypes = useMemo(() => {
    const chips: { key: string; label: string }[] = [];
    for (const t of TYPE_ORDER) {
      const n = grouped.get(t)?.length ?? 0;
      if (n === 0) continue;
      const label =
        t === 'credit_card'
          ? `Cards ${n}`
          : t === 'loan'
            ? `Loans ${n}`
            : `BNPL ${n}`;
      chips.push({ key: t, label });
    }
    return chips;
  }, [grouped]);

  return (
    <ScreenSafeArea tabScreen>
      <ScrollView
        contentContainerStyle={{
          paddingTop: theme.spacing.sm,
          paddingBottom: theme.spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.xs,
          }}
        >
          Debts
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginBottom: theme.spacing.md,
            lineHeight: 18,
          }}
        >
          Your portfolio, insights, and how you fund paydown.
        </Text>

        {/* 1 — Debt portfolio */}
        {debtCount > 0 && totalBalance != null ? (
          <Card
            style={{
              marginBottom: theme.spacing.md,
              paddingVertical: theme.spacing.md,
              borderWidth: 1,
              borderColor: theme.colors.border,
              ...theme.shadow.card,
            }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                marginBottom: 4,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              Debt portfolio
            </Text>
            <Text
              style={{
                fontSize: 28,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                marginBottom: 6,
              }}
            >
              £
              {totalBalance.toLocaleString(undefined, {
                minimumFractionDigits: 0,
                maximumFractionDigits: 0,
              })}
            </Text>
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textSecondary,
                marginBottom: theme.spacing.sm,
              }}
            >
              {debtCount} {debtCount === 1 ? 'account' : 'accounts'}
            </Text>

            {chipTypes.length > 0 ? (
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  marginBottom: theme.spacing.sm,
                }}
              >
                {chipTypes.map((c, i) => (
                  <View
                    key={c.key}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: theme.radius.chip,
                      backgroundColor: theme.colors.tintPrimary,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                      marginRight: i < chipTypes.length - 1 ? 8 : 0,
                      marginBottom: 6,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: theme.colors.textPrimary,
                      }}
                    >
                      {c.label}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {balancesByBucket.total > 0 ? (
              <View style={{ marginBottom: theme.spacing.sm }}>
                <View
                  style={{
                    flexDirection: 'row',
                    height: 8,
                    borderRadius: 4,
                    overflow: 'hidden',
                    backgroundColor: theme.colors.accent,
                  }}
                >
                  {balancesByBucket.cards > 0 ? (
                    <View
                      style={{
                        flex:
                          balancesByBucket.loans <= 0
                            ? 1
                            : balancesByBucket.cards,
                        backgroundColor: theme.colors.primary,
                      }}
                    />
                  ) : null}
                  {balancesByBucket.loans > 0 ? (
                    <View
                      style={{
                        flex:
                          balancesByBucket.cards <= 0
                            ? 1
                            : balancesByBucket.loans,
                        backgroundColor: theme.colors.secondary,
                      }}
                    />
                  ) : null}
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    marginTop: 6,
                  }}
                >
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textSecondary,
                    }}
                  >
                    Cards {cardPct}%
                  </Text>
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textSecondary,
                    }}
                  >
                    Loans & BNPL {loanPct}%
                  </Text>
                </View>
              </View>
            ) : null}

            {avgAprDisplay != null ? (
              <Text
                style={{
                  ...theme.typography.body,
                  fontWeight: '600',
                  color: theme.colors.textPrimary,
                  marginBottom: theme.spacing.xs,
                }}
              >
                Balance-weighted APR (model) ~{avgAprDisplay.toFixed(1)}%
              </Text>
            ) : null}

            {highestCostDebt ? (
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  lineHeight: 18,
                  marginBottom: 4,
                }}
              >
                Highest-cost: {highestCostDebt.debt.name} ·{' '}
                {highestCostDebt.apr.toFixed(1)}% APR
              </Text>
            ) : null}

            {zeroPctPresent ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginTop: 4,
                }}
              >
                <Ionicons
                  name="pricetag-outline"
                  size={14}
                  color={theme.colors.secondary}
                  style={{ marginRight: 4 }}
                />
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textSecondary,
                  }}
                >
                  0% or intro-rate balance in your portfolio
                </Text>
              </View>
            ) : null}
          </Card>
        ) : null}

        {/* 2 — Portfolio insights */}
        {insights.length > 0 ? (
          <View style={{ marginBottom: theme.spacing.md }}>
            <Text
              style={{
                fontSize: 13,
                fontWeight: '700',
                color: theme.colors.textSecondary,
                marginBottom: theme.spacing.sm,
                textTransform: 'uppercase',
                letterSpacing: 0.6,
              }}
            >
              Portfolio insights
            </Text>
            {insights.map((ins) => (
              <Card
                key={ins.id}
                style={{
                  marginBottom: theme.spacing.sm,
                  paddingVertical: theme.spacing.sm,
                  paddingHorizontal: theme.spacing.md,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceMuted,
                }}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '700',
                    color: theme.colors.primary,
                    marginBottom: 4,
                  }}
                >
                  {ins.title}
                </Text>
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textSecondary,
                    lineHeight: 18,
                  }}
                >
                  {ins.detail}
                </Text>
              </Card>
            ))}
          </View>
        ) : null}

        {/* 3 — Your debts + add */}
        {debtCount === 0 ? (
          <EmptyState
            icon="wallet-outline"
            title="No debts yet"
            body="Add what you owe so Settle can model paydown, insights, and roundups together."
            actionLabel="Add a debt"
            onActionPress={onAddDebt}
          />
        ) : (
          <>
            <Text
              style={{
                fontSize: 13,
                fontWeight: '700',
                color: theme.colors.textSecondary,
                marginBottom: theme.spacing.sm,
                textTransform: 'uppercase',
                letterSpacing: 0.6,
              }}
            >
              Your debts
            </Text>
            {TYPE_ORDER.map((type) => {
              const debts = grouped.get(type) ?? [];
              if (debts.length === 0) return null;
              return (
                <View key={type} style={{ marginBottom: theme.spacing.md }}>
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '700',
                      color: theme.colors.textSecondary,
                      marginBottom: theme.spacing.sm,
                      textTransform: 'uppercase',
                      letterSpacing: 0.6,
                    }}
                  >
                    {sectionHeading(type)}
                  </Text>
                  {debts.map((d) => {
                    const apr = effectiveAprForDebt(d, asOf).toFixed(1);
                    return (
                      <Card
                        key={d.id}
                        style={{
                          marginBottom: theme.spacing.sm,
                          paddingVertical: theme.spacing.md,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        }}
                      >
                        <TouchableOpacity
                          onPress={() => onOpenDebt(d)}
                          activeOpacity={0.7}
                          accessibilityRole="button"
                          accessibilityLabel={`${debtCardTitle(d)}, view and edit`}
                        >
                          <Text
                            style={{
                              fontSize: 17,
                              fontWeight: '700',
                              color: theme.colors.textPrimary,
                              marginBottom: 4,
                            }}
                          >
                            {d.name?.trim() || debtTypeLabel(d.type)}
                          </Text>
                          <Text
                            style={{
                              color: theme.colors.textSecondary,
                              fontSize: 15,
                            }}
                          >
                            Balance £{d.balance.toFixed(0)} · {apr}% APR · Min
                            £{d.minimumPayment.toFixed(0)}/mo
                          </Text>
                          <Text
                            style={{
                              color: theme.colors.primary,
                              fontWeight: '600',
                              marginTop: theme.spacing.sm,
                              fontSize: 14,
                            }}
                          >
                            View & edit →
                          </Text>
                        </TouchableOpacity>
                      </Card>
                    );
                  })}
                </View>
              );
            })}

            <TouchableOpacity
              onPress={onAddDebt}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Add another debt to your portfolio"
              style={{
                borderWidth: 1,
                borderStyle: 'dashed',
                borderColor: theme.colors.primary,
                borderRadius: theme.radius.card,
                padding: theme.spacing.md,
                marginBottom: theme.spacing.lg,
                backgroundColor: theme.colors.tintPrimary,
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: '700',
                  color: theme.colors.primary,
                  marginBottom: 4,
                }}
              >
                + Add a debt
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  lineHeight: 18,
                }}
              >
                Same flow as before — updates Plan and Strategy automatically.
              </Text>
            </TouchableOpacity>
          </>
        )}

        {/* 4 — Funding & automation */}
        <Text
          style={{
            fontSize: 13,
            fontWeight: '700',
            color: theme.colors.textSecondary,
            marginBottom: theme.spacing.sm,
            textTransform: 'uppercase',
            letterSpacing: 0.6,
          }}
        >
          Funding & automation
        </Text>
        <Card
          style={{
            marginBottom: theme.spacing.md,
            paddingVertical: theme.spacing.md,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          {showBankFeatures ? <>
          <TouchableOpacity
            onPress={onOpenRoundupsModule}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: theme.spacing.xs,
            }}
            accessibilityRole="button"
            accessibilityLabel="Roundups and linked accounts"
          >
            <View style={{ flex: 1, paddingRight: theme.spacing.sm }}>
              <Text
                style={{
                  ...theme.typography.body,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                }}
              >
                Roundups
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  marginTop: 2,
                }}
              >
                {roundupsMonthly > 0
                  ? `On · ~£${Math.round(roundupsMonthly)}/mo toward debt`
                  : 'Off — tap to enable spare-change roundups'}
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={theme.colors.textMuted}
            />
          </TouchableOpacity>

          <View
            style={{
              height: 1,
              backgroundColor: theme.colors.border,
              marginVertical: theme.spacing.sm,
            }}
          />

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: theme.spacing.xs,
            }}
          >
            <View style={{ flex: 1, paddingRight: theme.spacing.sm }}>
              <Text
                style={{
                  ...theme.typography.body,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                }}
              >
                Linked account
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  marginTop: 2,
                }}
              >
                {roundupSummary?.openBankingConnected
                  ? 'Open Banking connected — read-only for roundups & signals'
                  : 'Not linked — connect in Roundups to fund paydown from spending'}
              </Text>
            </View>
            {!roundupSummary?.openBankingConnected ? (
              <TouchableOpacity
                onPress={onOpenRoundupsModule}
                accessibilityRole="button"
                accessibilityLabel="Open roundups to link bank"
              >
                <Text
                  style={{
                    color: theme.colors.primary,
                    fontWeight: '700',
                    fontSize: 13,
                  }}
                >
                  Set up
                </Text>
              </TouchableOpacity>
            ) : (
              <Ionicons
                name="checkmark-circle"
                size={22}
                color={theme.colors.secondary}
              />
            )}
          </View>

          <View
            style={{
              height: 1,
              backgroundColor: theme.colors.border,
              marginVertical: theme.spacing.sm,
            }}
          />
          </> : null}

          <TouchableOpacity
            onPress={openStrategyTab}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: theme.spacing.xs,
            }}
            accessibilityRole="button"
            accessibilityLabel="Open Strategy tab to adjust recurring extra payments"
          >
            <View style={{ flex: 1, paddingRight: theme.spacing.sm }}>
              <Text
                style={{
                  ...theme.typography.body,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                }}
              >
                Recurring extra payments
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  marginTop: 2,
                }}
              >
                {strategyExtraMonthly > 0
                  ? `£${strategyExtraMonthly}/mo — edit on Strategy`
                  : 'Not set — add a recurring extra on Strategy to speed up payoff'}
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={20}
              color={theme.colors.textMuted}
            />
          </TouchableOpacity>
        </Card>

        {userId && apiClient ? (
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textMuted,
              marginTop: theme.spacing.sm,
              lineHeight: 18,
            }}
          >
            Edits save to your portfolio and feed your Plan and Strategy tabs.
          </Text>
        ) : null}
      </ScrollView>
    </ScreenSafeArea>
  );
};
