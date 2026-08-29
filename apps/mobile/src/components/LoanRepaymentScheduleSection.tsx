import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutChangeEvent,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path, Polyline } from 'react-native-svg';
import {
  buildLoanAmortizationSchedule,
  type AmortizationScheduleRow,
} from '@debtwise/core';
import { REPAYMENT_SCHEDULE_INTRO } from '../copy/ukConsumerCreditLoanExplainer';
import { theme } from '../ui/theme';
import { Card } from '../ui/Card';

type Props = {
  balanceStr: string;
  aprStr: string;
  minStr: string;
  termMonthsStr: string;
  /** Affects help copy (loan agreement vs BNPL plan). */
  variant?: 'loan' | 'bnpl';
};

/** Balance line; area below split by principal vs interest share of each payment. */
const CHART_HEIGHT = 152;
const Y_GUTTER = 44;
const TABLE_ROWS_PREVIEW = 12;

function formatGbp(n: number): string {
  return `£${n.toFixed(2)}`;
}

export function LoanRepaymentScheduleSection({
  balanceStr,
  aprStr,
  minStr,
  termMonthsStr,
  variant = 'loan',
}: Props) {
  const [balancePlotWidth, setBalancePlotWidth] = useState(0);
  const [selectedSegmentIndex, setSelectedSegmentIndex] = useState<number | null>(
    null
  );

  const openingBalance = Math.max(0, parseFloat(balanceStr) || 0);

  const schedule = useMemo((): AmortizationScheduleRow[] | null => {
    const balance = Math.max(0, parseFloat(balanceStr) || 0);
    const apr = Math.min(100, Math.max(0, parseFloat(aprStr) || 0));
    const minPay = Math.max(0, parseFloat(minStr) || 0);
    const term = termMonthsStr.trim()
      ? Math.floor(parseFloat(termMonthsStr) || 0)
      : 0;

    if (balance <= 0 || term <= 0) return null;
    return buildLoanAmortizationSchedule(balance, apr, term, minPay);
  }, [balanceStr, aprStr, minStr, termMonthsStr]);

  useEffect(() => {
    setSelectedSegmentIndex(null);
  }, [schedule]);

  const balanceChartGeometry = useMemo(() => {
    if (!schedule?.length || openingBalance <= 0 || balancePlotWidth <= 0)
      return null;

    const innerW = Math.max(1, balancePlotWidth);
    const h = CHART_HEIGHT;
    const yMax = Math.max(openingBalance, 1e-6);

    const yAtBalance = (balance: number) =>
      h - (Math.min(balance, yMax) / yMax) * h;

    const lastMonth = schedule[schedule.length - 1]?.month ?? schedule.length;
    const xAt = (month: number) =>
      lastMonth > 0 ? (month / lastMonth) * innerW : 0;

    const pts: { x: number; y: number }[] = [];
    pts.push({ x: xAt(0), y: yAtBalance(openingBalance) });
    for (const row of schedule) {
      pts.push({ x: xAt(row.month), y: yAtBalance(row.remainingBalance) });
    }

    const linePoints = pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

    const principalParts: string[] = [];
    const interestParts: string[] = [];

    const segments: {
      xL: number;
      xR: number;
      highlightD: string;
    }[] = [];

    for (let i = 0; i < schedule.length; i++) {
      const row = schedule[i];
      const xL = pts[i].x;
      const yTopL = pts[i].y;
      const xR = pts[i + 1].x;
      const yTopR = pts[i + 1].y;
      const pay = row.payment;
      /** Interest share of payment (rest is principal). */
      const interestShare =
        pay > 1e-9 ? Math.min(1, Math.max(0, row.interest / pay)) : 0;
      /**
       * Split the column from the balance line down to £0 (y = h): interest band
       * meets the balance line; principal band sits toward £0 (same split as table).
       */
      const yBoundaryL = yTopL + interestShare * (h - yTopL);
      const yBoundaryR = yTopR + interestShare * (h - yTopR);

      principalParts.push(
        `M ${xL.toFixed(2)} ${h} L ${xR.toFixed(2)} ${h} L ${xR.toFixed(2)} ${yBoundaryR.toFixed(2)} L ${xL.toFixed(2)} ${yBoundaryL.toFixed(2)} Z`
      );
      interestParts.push(
        `M ${xL.toFixed(2)} ${yBoundaryL.toFixed(2)} L ${xR.toFixed(2)} ${yBoundaryR.toFixed(2)} L ${xR.toFixed(2)} ${yTopR.toFixed(2)} L ${xL.toFixed(2)} ${yTopL.toFixed(2)} Z`
      );

      segments.push({
        xL,
        xR,
        highlightD: `M ${xL.toFixed(2)} ${h} L ${xR.toFixed(2)} ${h} L ${xR.toFixed(2)} ${yTopR.toFixed(2)} L ${xL.toFixed(2)} ${yTopL.toFixed(2)} Z`,
      });
    }

    return {
      linePoints,
      principalAreaD: principalParts.join(' '),
      interestAreaD: interestParts.join(' '),
      yMax,
      innerW,
      h,
      segments,
    };
  }, [schedule, openingBalance, balancePlotWidth]);

  const balancePositive = (parseFloat(balanceStr) || 0) > 0;
  const termEntered =
    termMonthsStr.trim() !== '' && Math.floor(parseFloat(termMonthsStr) || 0) > 0;

  if (!balancePositive) {
    return (
      <View style={{ marginTop: theme.spacing.lg }}>
        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.sm,
          }}
        >
          Repayment schedule
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            lineHeight: 20,
          }}
        >
          Enter your current balance above, then remaining term (months), to see how
          each payment splits between principal and interest.
        </Text>
      </View>
    );
  }

  if (!termEntered) {
    const sourceLine =
      variant === 'bnpl'
        ? 'your BNPL account, plan email, or checkout receipt'
        : 'your loan agreement, annual statement, lender app, or recent letter';
    return (
      <View style={{ marginTop: theme.spacing.lg }}>
        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.sm,
          }}
        >
          Repayment schedule
        </Text>
        <Card
          style={{
            paddingVertical: theme.spacing.md,
            backgroundColor: theme.colors.surfaceMuted,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Text
            style={{
              fontWeight: '700',
              color: theme.colors.textPrimary,
              marginBottom: theme.spacing.sm,
              fontSize: 15,
            }}
          >
            Enter remaining term (months) above
          </Text>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
              lineHeight: 22,
            }}
          >
            This is the number of monthly payments left on your{' '}
            {variant === 'bnpl' ? 'plan' : 'loan'}. You can usually find it on{' '}
            {sourceLine}. Tap Save when you&apos;re done — the chart updates from the
            fields above (you don&apos;t need to save to preview while editing).
          </Text>
        </Card>
      </View>
    );
  }

  if (!schedule) {
    return (
      <View style={{ marginTop: theme.spacing.lg }}>
        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.sm,
          }}
        >
          Repayment schedule
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            lineHeight: 20,
          }}
        >
          Check balance, APR, minimum payment, and remaining term — we couldn&apos;t
          build a schedule from the current numbers.
        </Text>
      </View>
    );
  }

  const tableRows = schedule.slice(0, TABLE_ROWS_PREVIEW);
  const moreCount = schedule.length - tableRows.length;

  const onBalanceChartLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - balancePlotWidth) > 1) setBalancePlotWidth(w);
  };

  return (
    <View style={{ marginTop: theme.spacing.lg }}>
      <Text
        style={{
          ...theme.typography.headingMedium,
          color: theme.colors.textPrimary,
          marginBottom: theme.spacing.xs,
        }}
      >
        Repayment schedule
      </Text>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textMuted,
          marginBottom: theme.spacing.md,
          lineHeight: 20,
        }}
      >
        {REPAYMENT_SCHEDULE_INTRO}
      </Text>

      <Card style={{ paddingVertical: theme.spacing.md, marginBottom: theme.spacing.sm }}>
        <Text
          style={{
            fontWeight: '700',
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.xs,
            fontSize: 15,
          }}
        >
          Balance and your payments
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            marginBottom: theme.spacing.sm,
            lineHeight: 20,
          }}
        >
          The line is what you still owe (loan balance). Each month&apos;s payment is
          principal + interest; under the curve, the band touching the line is the
          interest share of that payment, and the band toward £0 is principal (same
          split as the table). Tap a month for details.
        </Text>

        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'flex-start',
            flexWrap: 'wrap',
            gap: theme.spacing.md,
            marginBottom: theme.spacing.sm,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 12,
                height: 12,
                borderRadius: 2,
                backgroundColor: theme.colors.primary,
                marginRight: 8,
              }}
            />
            <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
              Balance left
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 12,
                height: 12,
                borderRadius: 2,
                backgroundColor: theme.colors.chartVerticalPayoff,
                marginRight: 8,
              }}
            />
            <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
              Principal (toward £0)
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 12,
                height: 12,
                borderRadius: 2,
                backgroundColor: theme.colors.chartVerticalTransfer,
                marginRight: 8,
              }}
            />
            <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
              Interest (meets balance line)
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row' }}>
          <View
            style={{
              width: Y_GUTTER,
              height: CHART_HEIGHT,
              justifyContent: 'space-between',
              paddingRight: 6,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                color: theme.colors.textMuted,
                textAlign: 'right',
              }}
              numberOfLines={1}
            >
              {formatGbp(balanceChartGeometry?.yMax ?? openingBalance)}
            </Text>
            <Text
              style={{
                fontSize: 11,
                color: theme.colors.textMuted,
                textAlign: 'right',
              }}
              numberOfLines={1}
            >
              {formatGbp((balanceChartGeometry?.yMax ?? openingBalance) * 0.5)}
            </Text>
            <Text
              style={{
                fontSize: 11,
                color: theme.colors.textMuted,
                textAlign: 'right',
              }}
              numberOfLines={1}
            >
              £0
            </Text>
          </View>
          <View style={{ flex: 1 }} onLayout={onBalanceChartLayout}>
            {balanceChartGeometry ? (
              <View
                style={{
                  position: 'relative',
                  width: balanceChartGeometry.innerW,
                  height: balanceChartGeometry.h,
                  alignSelf: 'flex-start',
                }}
                collapsable={false}
              >
                <Svg width={balanceChartGeometry.innerW} height={balanceChartGeometry.h}>
                <Path
                  d={balanceChartGeometry.principalAreaD}
                  fill={theme.colors.chartVerticalPayoff}
                  fillOpacity={0.45}
                />
                <Path
                  d={balanceChartGeometry.interestAreaD}
                  fill={theme.colors.chartVerticalTransfer}
                  fillOpacity={0.5}
                />
                  {selectedSegmentIndex !== null &&
                  balanceChartGeometry.segments[selectedSegmentIndex] ? (
                    <Path
                      d={balanceChartGeometry.segments[selectedSegmentIndex].highlightD}
                      fill={theme.colors.primary}
                      fillOpacity={0.14}
                      stroke={theme.colors.primary}
                      strokeWidth={1.5}
                      strokeOpacity={0.85}
                    />
                  ) : null}
                  <Polyline
                    points={balanceChartGeometry.linePoints}
                    fill="none"
                    stroke={theme.colors.primary}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
                {balanceChartGeometry.segments.map((seg, i) => (
                  <Pressable
                    key={`hit-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Month ${schedule![i].month}, remaining balance ${formatGbp(schedule![i].remainingBalance)}`}
                    onPress={() => setSelectedSegmentIndex(i)}
                    style={{
                      position: 'absolute',
                      left: seg.xL,
                      top: 0,
                      width: Math.max(seg.xR - seg.xL, 4),
                      height: balanceChartGeometry.h,
                    }}
                  />
                ))}
              </View>
            ) : (
              <View style={{ height: CHART_HEIGHT }} />
            )}
          </View>
        </View>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginTop: theme.spacing.xs,
          }}
        >
          Month 0 = before the first payment · Month {schedule.length} = loan cleared ·{' '}
          {schedule.length} month{schedule.length === 1 ? '' : 's'} in this model
        </Text>
      </Card>

      <Card style={{ paddingVertical: theme.spacing.md, marginBottom: theme.spacing.sm }}>
        <Text
          style={{
            fontWeight: '700',
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.sm,
            fontSize: 15,
          }}
        >
          Month-by-month breakdown
        </Text>
        <View
          style={{
            flexDirection: 'row',
            paddingBottom: theme.spacing.sm,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <Text style={{ flex: 0.85, fontSize: 12, fontWeight: '700', color: theme.colors.textMuted }}>
            #
          </Text>
          <Text style={{ flex: 1.15, fontSize: 12, fontWeight: '700', color: theme.colors.textMuted }}>
            Principal
          </Text>
          <Text style={{ flex: 1.15, fontSize: 12, fontWeight: '700', color: theme.colors.textMuted }}>
            Interest
          </Text>
          <Text style={{ flex: 1.35, fontSize: 12, fontWeight: '700', color: theme.colors.textMuted }}>
            Balance after
          </Text>
        </View>
        {tableRows.map((row) => (
          <View
            key={row.month}
            style={{
              flexDirection: 'row',
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.accent,
            }}
          >
            <Text style={{ flex: 0.85, fontSize: 13, color: theme.colors.textPrimary }}>
              {row.month}
            </Text>
            <Text style={{ flex: 1.15, fontSize: 13, color: theme.colors.textPrimary }}>
              {formatGbp(row.principal)}
            </Text>
            <Text style={{ flex: 1.15, fontSize: 13, color: theme.colors.textPrimary }}>
              {formatGbp(row.interest)}
            </Text>
            <Text style={{ flex: 1.35, fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary }}>
              {formatGbp(row.remainingBalance)}
            </Text>
          </View>
        ))}
        {moreCount > 0 ? (
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textMuted,
              marginTop: theme.spacing.sm,
            }}
          >
            + {moreCount} more month{moreCount === 1 ? '' : 's'} (same pattern until £0)
          </Text>
        ) : null}
      </Card>

      <Modal
        visible={
          selectedSegmentIndex !== null &&
          schedule !== null &&
          selectedSegmentIndex >= 0 &&
          selectedSegmentIndex < schedule.length
        }
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setSelectedSegmentIndex(null)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setSelectedSegmentIndex(null)}
            accessibilityLabel="Dismiss"
          />
          <View
            pointerEvents="box-none"
            style={styles.modalContentLayer}
          >
            {selectedSegmentIndex !== null && schedule[selectedSegmentIndex] ? (
              <Card style={styles.modalCard}>
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '700',
                    color: theme.colors.textSecondary,
                    marginBottom: 4,
                  }}
                >
                  Month {schedule[selectedSegmentIndex].month}
                </Text>
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    marginBottom: theme.spacing.sm,
                  }}
                >
                  After this payment
                </Text>
                <Text
                  style={{
                    fontSize: 28,
                    fontWeight: '700',
                    color: theme.colors.primary,
                    marginBottom: 4,
                  }}
                >
                  {formatGbp(schedule[selectedSegmentIndex].remainingBalance)}
                </Text>
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textSecondary,
                    marginBottom: theme.spacing.md,
                  }}
                >
                  Remaining balance
                </Text>
                <View
                  style={{
                    borderTopWidth: 1,
                    borderTopColor: theme.colors.border,
                    paddingTop: theme.spacing.sm,
                    gap: 8,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text style={{ ...theme.typography.caption, color: theme.colors.textMuted }}>
                      Principal
                    </Text>
                    <Text style={{ fontWeight: '600', color: theme.colors.textPrimary }}>
                      {formatGbp(schedule[selectedSegmentIndex].principal)}
                    </Text>
                  </View>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text style={{ ...theme.typography.caption, color: theme.colors.textMuted }}>
                      Interest
                    </Text>
                    <Text style={{ fontWeight: '600', color: theme.colors.textPrimary }}>
                      {formatGbp(schedule[selectedSegmentIndex].interest)}
                    </Text>
                  </View>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text style={{ ...theme.typography.caption, color: theme.colors.textMuted }}>
                      Payment
                    </Text>
                    <Text style={{ fontWeight: '600', color: theme.colors.textPrimary }}>
                      {formatGbp(schedule[selectedSegmentIndex].payment)}
                    </Text>
                  </View>
                </View>
                <Pressable
                  onPress={() => setSelectedSegmentIndex(null)}
                  style={{
                    marginTop: theme.spacing.md,
                    alignSelf: 'flex-start',
                    paddingVertical: 8,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: '600',
                      color: theme.colors.primary,
                    }}
                  >
                    Close
                  </Text>
                </Pressable>
              </Card>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(28, 27, 25, 0.45)',
  },
  /** Centers the card; box-none so taps outside the card hit the backdrop Pressable. */
  modalContentLayer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 320,
    paddingVertical: 20,
    paddingHorizontal: 20,
  },
});
