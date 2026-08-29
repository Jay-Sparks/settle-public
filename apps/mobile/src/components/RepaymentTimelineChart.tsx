import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline } from 'react-native-svg';
import type { MonthlySnapshot } from '@debtwise/core';
import { theme } from '../ui/theme';
import { payoffMonthsWhenIndividualDebtsReachZero } from '../utils/payoffMonthsFromTimeline';

const PLOT_HEIGHT = 168;
const Y_GUTTER = 46;
const TOP_TITLE = 22;

const DEBT_LINE_COLORS = [
  theme.colors.primary,
  theme.colors.secondary,
  '#7A9B8E',
  '#9A8B7A',
  '#6B8E9E',
] as const;

type DetailProps = {
  mode: 'detail';
  timeline: MonthlySnapshot[];
  debtLabels?: Record<string, string>;
};

type CompareProps = {
  mode: 'compare';
  baselineTimeline: MonthlySnapshot[];
  strategyTimeline: MonthlySnapshot[];
  strategyExtraMonthly: number;
  /** Dashboard: less heading/footer duplication so the chart fits above the fold. */
  compact?: boolean;
  /** One line under the chart (default when compact). */
  chartCaption?: string;
  /**
   * Per-debt payoff verticals; many debts make the chart noisy.
   * Default: on for full compare, off for compact dashboard.
   */
  showIndividualPayoffMarkers?: boolean;
  /** Months sooner debt-free vs minimum-only (compact benefit pill). */
  monthsFaster?: number;
  /** Baseline reached the engine safety horizon with debt still outstanding. */
  baselineVeryLong?: boolean;
};

export type RepaymentTimelineChartProps = DetailProps | CompareProps;

function maxTotalBalance(timeline: MonthlySnapshot[]): number {
  let m = 0;
  for (const s of timeline) {
    m = Math.max(m, s.totalBalance);
  }
  return Math.max(m, 1);
}

function maxTotalAcrossTimelines(timelines: MonthlySnapshot[][]): number {
  let m = 0;
  for (const tl of timelines) {
    m = Math.max(m, maxTotalBalance(tl));
  }
  return Math.max(m, 1);
}

function maxBalanceAcrossTimeline(timeline: MonthlySnapshot[]): number {
  let maxV = 0;
  for (const snap of timeline) {
    maxV = Math.max(maxV, snap.totalBalance);
    for (const d of snap.debts) {
      maxV = Math.max(maxV, d.balance);
    }
  }
  return Math.max(maxV, 1);
}

function formatDebtK(n: number): string {
  const v = Math.round(n);
  if (v >= 1000) {
    const k = v / 1000;
    return `£${k >= 10 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `£${v}`;
}

function YAxisLabels({ yMax }: { yMax: number }) {
  return (
    <View
      style={{
        width: Y_GUTTER,
        height: PLOT_HEIGHT,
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
        {formatDebtK(yMax)}
      </Text>
      <Text
        style={{
          fontSize: 11,
          color: theme.colors.textMuted,
          textAlign: 'right',
        }}
        numberOfLines={1}
      >
        {formatDebtK(yMax * 0.5)}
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
  );
}

function XAxisLabels({
  plotW,
  maxMonth,
}: {
  plotW: number;
  maxMonth: number;
}) {
  const mid = Math.round(maxMonth / 2);
  return (
    <View style={{ marginLeft: Y_GUTTER, width: plotW, marginTop: 6 }}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        <Text style={{ fontSize: 11, color: theme.colors.textMuted }}>0</Text>
        {maxMonth >= 2 ? (
          <Text style={{ fontSize: 11, color: theme.colors.textMuted }}>
            {mid} mo
          </Text>
        ) : (
          <View />
        )}
        <Text style={{ fontSize: 11, color: theme.colors.textMuted }}>
          {maxMonth} mo
        </Text>
      </View>
      <Text
        style={{
          fontSize: 11,
          color: theme.colors.textSecondary,
          textAlign: 'center',
          marginTop: 4,
        }}
      >
        Time (months)
      </Text>
    </View>
  );
}

function PlotChrome({ plotW, subtle }: { plotW: number; subtle?: boolean }) {
  const gridOpacity = subtle ? 0.22 : 0.55;
  return (
    <G>
      <Line
        x1={0}
        y1={0}
        x2={0}
        y2={PLOT_HEIGHT}
        stroke={theme.colors.borderStrong}
        strokeWidth={1}
      />
      <Line
        x1={0}
        y1={PLOT_HEIGHT}
        x2={plotW}
        y2={PLOT_HEIGHT}
        stroke={theme.colors.borderStrong}
        strokeWidth={1}
      />
      {(subtle ? [0.5] : [0.25, 0.5, 0.75]).map((t) => (
        <Line
          key={`h-${t}`}
          x1={0}
          y1={PLOT_HEIGHT * (1 - t)}
          x2={plotW}
          y2={PLOT_HEIGHT * (1 - t)}
          stroke={theme.colors.border}
          strokeWidth={1}
          opacity={gridOpacity}
        />
      ))}
    </G>
  );
}

function totalBalanceAtMonth(tl: MonthlySnapshot[], m: number): number {
  if (m >= tl.length) return 0;
  return tl[m].totalBalance;
}

/** Closed path: strategy curve (0→maxM) then baseline curve (maxM→0), chart coords. */
function compareStrategyAdvantagePath(args: {
  baselineTimeline: MonthlySnapshot[];
  strategyTimeline: MonthlySnapshot[];
  maxM: number;
  plotW: number;
  yMaxVal: number;
}): string | null {
  const { baselineTimeline, strategyTimeline, maxM, plotW, yMaxVal } = args;
  if (maxM < 1) return null;
  const xAt = (month: number) => (month / maxM) * plotW;
  const yAt = (balance: number) =>
    PLOT_HEIGHT - (balance / yMaxVal) * PLOT_HEIGHT;

  let hasGap = false;
  for (let m = 0; m <= maxM; m++) {
    const bs = totalBalanceAtMonth(strategyTimeline, m);
    const bb = totalBalanceAtMonth(baselineTimeline, m);
    if (bb - bs > 1) {
      hasGap = true;
      break;
    }
  }
  if (!hasGap) return null;

  const parts: string[] = [];
  for (let m = 0; m <= maxM; m++) {
    const x = xAt(m);
    const y = yAt(totalBalanceAtMonth(strategyTimeline, m));
    parts.push(m === 0 ? `M ${x} ${y}` : `L ${x} ${y}`);
  }
  for (let m = maxM; m >= 0; m--) {
    const x = xAt(m);
    const y = yAt(totalBalanceAtMonth(baselineTimeline, m));
    parts.push(`L ${x} ${y}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

export const RepaymentTimelineChart: React.FC<RepaymentTimelineChartProps> = (
  props
) => {
  const [width, setWidth] = useState(320);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setWidth(w);
  };

  if (props.mode === 'compare') {
    return (
      <CompareChart
        {...props}
        width={width}
        onLayout={onLayout}
      />
    );
  }

  return (
    <DetailChart
      timeline={props.timeline}
      debtLabels={props.debtLabels}
      width={width}
      onLayout={onLayout}
    />
  );
};

function CompareChart({
  baselineTimeline,
  strategyTimeline,
  strategyExtraMonthly,
  compact = false,
  chartCaption,
  showIndividualPayoffMarkers,
  monthsFaster,
  baselineVeryLong,
  width,
  onLayout,
}: CompareProps & {
  width: number;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  const markersOn = showIndividualPayoffMarkers ?? !compact;
  const caption = chartCaption;
  const plotData = useMemo(() => {
    const yMaxVal = maxTotalAcrossTimelines([
      baselineTimeline,
      strategyTimeline,
    ]);
    const bLast = baselineTimeline[baselineTimeline.length - 1];
    const sLast = strategyTimeline[strategyTimeline.length - 1];
    const maxM = Math.max(bLast?.month ?? 0, sLast?.month ?? 0, 1);
    const plotW = Math.max(width - Y_GUTTER, 60);
    const xAt = (month: number) => (month / maxM) * plotW;
    const yAt = (balance: number) =>
      PLOT_HEIGHT - (balance / yMaxVal) * PLOT_HEIGHT;

    const basePts = baselineTimeline
      .map((s) => `${xAt(s.month)},${yAt(s.totalBalance)}`)
      .join(' ');
    const stratPts = strategyTimeline
      .map((s) => `${xAt(s.month)},${yAt(s.totalBalance)}`)
      .join(' ');

    const s0 = baselineTimeline[0];
    const start = s0
      ? { x: xAt(s0.month), y: yAt(s0.totalBalance) }
      : null;
    const be = bLast
      ? { x: xAt(bLast.month), y: yAt(bLast.totalBalance) }
      : null;
    const se = sLast
      ? { x: xAt(sLast.month), y: yAt(sLast.totalBalance) }
      : null;

    const payoffBaselineMonths = payoffMonthsWhenIndividualDebtsReachZero(
      baselineTimeline
    );
    const payoffStrategyMonths = payoffMonthsWhenIndividualDebtsReachZero(
      strategyTimeline
    );
    const payoffBaselineXsList = payoffBaselineMonths.map((m) => xAt(m));
    const payoffStrategyXsList = payoffStrategyMonths.map((m) => xAt(m));

    const advantagePathD =
      compact
        ? compareStrategyAdvantagePath({
            baselineTimeline,
            strategyTimeline,
            maxM,
            plotW,
            yMaxVal,
          })
        : null;

    return {
      yMaxVal,
      maxM,
      plotW,
      baselinePts: basePts,
      strategyPts: stratPts,
      startPt: start,
      baselineEnd: be,
      strategyEnd: se,
      payoffBaselineXs: payoffBaselineXsList,
      payoffStrategyXs: payoffStrategyXsList,
      advantagePathD,
    };
  }, [baselineTimeline, strategyTimeline, width, compact]);

  const {
    yMaxVal,
    maxM,
    plotW,
    baselinePts,
    strategyPts,
    startPt,
    baselineEnd,
    strategyEnd,
    payoffBaselineXs,
    payoffStrategyXs,
    advantagePathD,
  } = plotData;

  if (baselineTimeline.length < 2 || strategyTimeline.length < 2) {
    return (
      <View style={{ paddingVertical: theme.spacing.md }}>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            textAlign: 'center',
          }}
        >
          Nothing to chart yet.
        </Text>
      </View>
    );
  }

  return (
    <View onLayout={onLayout}>
      {!compact ? (
        <Text
          style={{
            fontSize: 11,
            color: theme.colors.textSecondary,
            textAlign: 'center',
            marginBottom: 6,
            minHeight: TOP_TITLE,
          }}
        >
          Total debt (£) vs time
        </Text>
      ) : null}
      {compact && baselineVeryLong ? (
        <View
          style={{
            alignSelf: 'stretch',
            backgroundColor: theme.colors.tintSuccess,
            borderRadius: theme.radius.button,
            paddingVertical: 10,
            paddingHorizontal: theme.spacing.md,
            marginBottom: theme.spacing.sm,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Text
            style={{
              fontSize: 15,
              fontWeight: '700',
              color: theme.colors.primary,
              textAlign: 'center',
            }}
          >
            Minimum-payment projection exceeds 50 years
          </Text>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
              textAlign: 'center',
              marginTop: 4,
            }}
          >
            The model still has debt outstanding at its 600-month safety limit, so it cannot calculate a truthful debt-free difference.
          </Text>
        </View>
      ) : compact && monthsFaster != null && monthsFaster > 0 ? (
        <View
          style={{
            alignSelf: 'stretch',
            backgroundColor: theme.colors.tintSuccess,
            borderRadius: theme.radius.button,
            paddingVertical: 10,
            paddingHorizontal: theme.spacing.md,
            marginBottom: theme.spacing.sm,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Text
            style={{
              fontSize: 15,
              fontWeight: '700',
              color: theme.colors.primary,
              textAlign: 'center',
            }}
          >
            ~{monthsFaster} month{monthsFaster === 1 ? '' : 's'} sooner debt-free
          </Text>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
              textAlign: 'center',
              marginTop: 4,
            }}
          >
            vs paying only minimums (this model)
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
        <YAxisLabels yMax={yMaxVal} />
        <Svg width={plotW} height={PLOT_HEIGHT}>
          <PlotChrome plotW={plotW} subtle={compact} />
          {markersOn
            ? payoffBaselineXs.map((x, i) => (
                <Line
                  key={`payoff-base-${i}`}
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={PLOT_HEIGHT}
                  stroke={theme.colors.chartVerticalBaselinePayoff}
                  strokeWidth={2}
                  strokeDasharray="3 5"
                  opacity={0.92}
                />
              ))
            : null}
          {markersOn
            ? payoffStrategyXs.map((x, i) => (
                <Line
                  key={`payoff-strat-${i}`}
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={PLOT_HEIGHT}
                  stroke={theme.colors.chartVerticalPayoff}
                  strokeWidth={2}
                  strokeDasharray="4 6"
                  opacity={0.95}
                />
              ))
            : null}
          {advantagePathD ? (
            <Path
              d={advantagePathD}
              fill={theme.colors.tintPrimaryStrong}
              fillOpacity={0.42}
              stroke="none"
            />
          ) : null}
          <Polyline
            points={baselinePts}
            fill="none"
            stroke={theme.colors.chartBaselineLine}
            strokeWidth={compact ? 2 : 2.5}
            strokeDasharray="8 5"
            strokeOpacity={compact ? 0.62 : 1}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <Polyline
            points={strategyPts}
            fill="none"
            stroke={theme.colors.chartStrategyLine}
            strokeWidth={compact ? 3 : 2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {startPt ? (
            <Circle
              cx={startPt.x}
              cy={startPt.y}
              r={compact ? 4 : 5}
              fill={theme.colors.surface}
              stroke={theme.colors.textSecondary}
              strokeWidth={compact ? 1.5 : 2}
            />
          ) : null}
          {baselineEnd ? (
            <Circle
              cx={baselineEnd.x}
              cy={baselineEnd.y}
              r={compact ? 3.5 : 4}
              fill={theme.colors.chartBaselineLine}
              stroke={theme.colors.surface}
              strokeWidth={1.5}
            />
          ) : null}
          {strategyEnd ? (
            <Circle
              cx={strategyEnd.x}
              cy={strategyEnd.y}
              r={compact ? 4.5 : 5}
              fill={theme.colors.chartStrategyLine}
              stroke={theme.colors.surface}
              strokeWidth={2}
            />
          ) : null}
        </Svg>
      </View>
      <XAxisLabels plotW={plotW} maxMonth={maxM} />

      <View style={{ marginTop: compact ? theme.spacing.xs : theme.spacing.sm }}>
        {compact ? (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'center',
              alignItems: 'center',
              gap: theme.spacing.md,
              marginBottom: 8,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                maxWidth: '48%',
              }}
            >
              <Svg width={28} height={8}>
                <Line
                  x1={0}
                  y1={4}
                  x2={28}
                  y2={4}
                  stroke={theme.colors.chartBaselineLine}
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  strokeLinecap="round"
                  strokeOpacity={0.65}
                />
              </Svg>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textPrimary,
                  flexShrink: 1,
                }}
                numberOfLines={2}
              >
                Minimum payments only
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                maxWidth: '48%',
              }}
            >
              <Svg width={28} height={8}>
                <Line
                  x1={0}
                  y1={4}
                  x2={28}
                  y2={4}
                  stroke={theme.colors.chartStrategyLine}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
              </Svg>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textPrimary,
                  flexShrink: 1,
                  fontWeight: '600',
                }}
                numberOfLines={2}
              >
                Your plan
                {strategyExtraMonthly > 0
                  ? ` (+£${strategyExtraMonthly}/mo)`
                  : ''}
              </Text>
            </View>
          </View>
        ) : (
          <>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <Svg width={36} height={10}>
                <Line
                  x1={0}
                  y1={5}
                  x2={36}
                  y2={5}
                  stroke={theme.colors.chartBaselineLine}
                  strokeWidth={2.5}
                  strokeDasharray="8 5"
                  strokeLinecap="round"
                />
              </Svg>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textPrimary,
                }}
              >
                Current plan (minimum payments)
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <Svg width={36} height={10}>
                <Line
                  x1={0}
                  y1={5}
                  x2={36}
                  y2={5}
                  stroke={theme.colors.chartStrategyLine}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
              </Svg>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textPrimary,
                }}
              >
                Your plan
                {strategyExtraMonthly > 0
                  ? ` (+£${strategyExtraMonthly}/mo)`
                  : ''}
              </Text>
            </View>
          </>
        )}
        {!compact && payoffBaselineXs.length > 0 ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              marginBottom: 4,
            }}
          >
            <Svg width={36} height={10}>
              <Line
                x1={18}
                y1={0}
                x2={18}
                y2={10}
                stroke={theme.colors.chartVerticalBaselinePayoff}
                strokeWidth={2}
                strokeDasharray="3 5"
              />
            </Svg>
            <Text
              style={{ ...theme.typography.caption, color: theme.colors.textPrimary }}
            >
              Slate vertical — a debt reaches £0 on minimum payments only
            </Text>
          </View>
        ) : null}
        {!compact && payoffStrategyXs.length > 0 ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              marginBottom: 4,
            }}
          >
            <Svg width={36} height={10}>
              <Line
                x1={18}
                y1={0}
                x2={18}
                y2={10}
                stroke={theme.colors.chartVerticalPayoff}
                strokeWidth={2}
                strokeDasharray="4 6"
              />
            </Svg>
            <Text
              style={{ ...theme.typography.caption, color: theme.colors.textPrimary }}
            >
              Blue vertical — a debt reaches £0 on your plan
            </Text>
          </View>
        ) : null}
      </View>
      {caption ? (
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            marginTop: theme.spacing.xs,
            textAlign: 'center',
          }}
        >
          {caption}
        </Text>
      ) : null}
      {!compact ? (
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginTop: theme.spacing.xs,
          }}
        >
          Combined balance vs months. Loans with a remaining term use a standard
          amortised payment in the model; cards stay revolving. Adjust extra on the
          Strategy tab.
        </Text>
      ) : null}
    </View>
  );
}

function DetailChart({
  timeline,
  debtLabels,
  width,
  onLayout,
}: {
  timeline: MonthlySnapshot[];
  debtLabels?: Record<string, string>;
  width: number;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  const detailPlot = useMemo(() => {
    const maxB = maxBalanceAcrossTimeline(timeline);
    const last = timeline[timeline.length - 1];
    const maxM = Math.max(last?.month ?? 0, 1);
    const plotW = Math.max(width - Y_GUTTER, 60);
    const xAt = (month: number) => (month / maxM) * plotW;
    const yAt = (balance: number) =>
      PLOT_HEIGHT - (balance / maxB) * PLOT_HEIGHT;

    const ids = timeline[0]?.debts.map((d) => d.id) ?? [];
    const lines: { points: string; color: string; key: string }[] = [];

    const totalPts = timeline
      .map((s) => `${xAt(s.month)},${yAt(s.totalBalance)}`)
      .join(' ');

    if (ids.length <= 1) {
      lines.push({
        key: 'total',
        points: totalPts,
        color: theme.colors.primary,
      });
    } else {
      ids.forEach((id, idx) => {
        const pts = timeline
          .map((s) => {
            const b = s.debts.find((d) => d.id === id)?.balance ?? 0;
            return `${xAt(s.month)},${yAt(b)}`;
          })
          .join(' ');
        lines.push({
          key: id,
          points: pts,
          color: DEBT_LINE_COLORS[idx % DEBT_LINE_COLORS.length],
        });
      });
      lines.push({
        key: 'total',
        points: totalPts,
        color: theme.colors.primary,
      });
    }

    const start = timeline[0];
    const end = timeline[timeline.length - 1];
    const payoffMonthList =
      payoffMonthsWhenIndividualDebtsReachZero(timeline);
    const payoffXsList = payoffMonthList.map((m) => xAt(m));

    return {
      maxB,
      maxM,
      plotW,
      polylines: lines,
      startEnd: start && end
        ? {
            start: { x: xAt(start.month), y: yAt(start.totalBalance) },
            end: { x: xAt(end.month), y: yAt(end.totalBalance) },
          }
        : null,
      payoffXs: payoffXsList,
    };
  }, [timeline, width]);

  const { maxB, maxM, plotW, polylines, startEnd, payoffXs } = detailPlot;

  if (timeline.length < 2) {
    return (
      <View style={{ paddingVertical: theme.spacing.md }}>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            textAlign: 'center',
          }}
        >
          Nothing to chart yet.
        </Text>
      </View>
    );
  }

  return (
    <View onLayout={onLayout}>
      <Text
        style={{
          fontSize: 11,
          color: theme.colors.textSecondary,
          textAlign: 'center',
          marginBottom: 6,
          minHeight: TOP_TITLE,
        }}
      >
        Total debt (£) vs time
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
        <YAxisLabels yMax={maxB} />
        <Svg width={plotW} height={PLOT_HEIGHT}>
          <PlotChrome plotW={plotW} />
          {payoffXs.map((x, i) => (
            <Line
              key={`payoff-${i}`}
              x1={x}
              y1={0}
              x2={x}
              y2={PLOT_HEIGHT}
              stroke={theme.colors.chartVerticalPayoff}
              strokeWidth={2}
              strokeDasharray="4 6"
              opacity={0.95}
            />
          ))}
          {polylines.map((pl) => (
            <Polyline
              key={pl.key}
              points={pl.points}
              fill="none"
              stroke={pl.color}
              strokeWidth={pl.key === 'total' ? 2.5 : 1.5}
              strokeOpacity={pl.key === 'total' ? 1 : 0.75}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {startEnd ? (
            <>
              <Circle
                cx={startEnd.start.x}
                cy={startEnd.start.y}
                r={5}
                fill={theme.colors.surface}
                stroke={theme.colors.primary}
                strokeWidth={2}
              />
              <Circle
                cx={startEnd.end.x}
                cy={startEnd.end.y}
                r={5}
                fill={theme.colors.secondary}
                stroke={theme.colors.surface}
                strokeWidth={2}
              />
            </>
          ) : null}
        </Svg>
      </View>
      <XAxisLabels plotW={plotW} maxMonth={maxM} />

      {timeline[0].debts.length > 0 ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: theme.spacing.sm,
          }}
        >
          {timeline[0].debts.length > 1 ? (
            <>
              <Text
                style={{ ...theme.typography.caption, color: theme.colors.primary }}
              >
                ● Total
              </Text>
              {timeline[0].debts.map((d, idx) => (
                <Text
                  key={d.id}
                  style={{
                    ...theme.typography.caption,
                    color: DEBT_LINE_COLORS[idx % DEBT_LINE_COLORS.length],
                  }}
                  numberOfLines={1}
                >
                  ● {debtLabels?.[d.id] ?? d.id.slice(0, 8)}
                </Text>
              ))}
            </>
          ) : (
            <Text
              style={{ ...theme.typography.caption, color: theme.colors.primary }}
            >
              ● Total balance
            </Text>
          )}
        </View>
      ) : null}
      {payoffXs.length > 0 ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            marginTop: theme.spacing.sm,
          }}
        >
          <Svg width={36} height={10}>
            <Line
              x1={18}
              y1={0}
              x2={18}
              y2={10}
              stroke={theme.colors.chartVerticalPayoff}
              strokeWidth={2}
              strokeDasharray="4 6"
            />
          </Svg>
          <Text
            style={{ ...theme.typography.caption, color: theme.colors.textPrimary }}
          >
            Blue vertical — a debt reaches £0 in this model
          </Text>
        </View>
      ) : null}
    </View>
  );
}
