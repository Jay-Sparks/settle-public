import React, { useMemo, useState } from 'react';
import type { MonthlySnapshot } from '@debtwise/core';
import {
  LayoutChangeEvent,
  Pressable,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path, Polyline, Text as SvgText } from 'react-native-svg';
import { theme } from '../ui/theme';
import { lerpTimelines } from '../utils/timelineLerp';

const PLOT_HEIGHT = 176;
const Y_GUTTER = 44;

/** Light grey dashed baseline for comparison chart (high contrast vs primary). */
const BASELINE_STROKE = '#B8BEC4';

function maxTotalBalance(timeline: MonthlySnapshot[]): number {
  let m = 0;
  for (const s of timeline) m = Math.max(m, s.totalBalance);
  return Math.max(m, 1);
}

function maxAcross(timelines: MonthlySnapshot[][]): number {
  let m = 0;
  for (const tl of timelines) m = Math.max(m, maxTotalBalance(tl));
  return Math.max(m, 1);
}

function formatK(n: number): string {
  const v = Math.round(n);
  if (v >= 1000) return `£${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return `£${v}`;
}

function balanceAtMonth(timeline: MonthlySnapshot[], month: number): number {
  if (timeline.length === 0) return 0;
  const last = timeline[timeline.length - 1];
  if (month >= last.month) return last.totalBalance;
  for (let i = 0; i < timeline.length - 1; i++) {
    const a = timeline[i];
    const b = timeline[i + 1];
    if (month >= a.month && month <= b.month) {
      if (b.month === a.month) return a.totalBalance;
      const t = (month - a.month) / (b.month - a.month);
      return a.totalBalance + t * (b.totalBalance - a.totalBalance);
    }
  }
  return timeline[0].totalBalance;
}

function buildAreaPathD(
  domainMax: number,
  plotW: number,
  plotH: number,
  yAt: (balance: number) => number,
  xAt: (month: number) => number,
  baselineT: MonthlySnapshot[],
  selectedT: MonthlySnapshot[]
): string {
  const maxM = Math.min(Math.floor(domainMax), 2000);
  if (maxM < 0) return '';
  const ptsB: { x: number; y: number }[] = [];
  const ptsS: { x: number; y: number }[] = [];
  for (let m = 0; m <= maxM; m++) {
    const yb = balanceAtMonth(baselineT, m);
    const ys = balanceAtMonth(selectedT, m);
    ptsB.push({ x: xAt(m), y: yAt(yb) });
    ptsS.push({ x: xAt(m), y: yAt(ys) });
  }
  if (ptsB.length === 0) return '';
  let d = `M ${ptsB[0].x},${ptsB[0].y}`;
  for (let i = 1; i < ptsB.length; i++) {
    d += ` L ${ptsB[i].x},${ptsB[i].y}`;
  }
  for (let i = ptsS.length - 1; i >= 0; i--) {
    d += ` L ${ptsS[i].x},${ptsS[i].y}`;
  }
  d += ' Z';
  return d;
}

export type ScenarioChartTimelineBlend = {
  fromBaseline: MonthlySnapshot[];
  fromSelected: MonthlySnapshot[];
  toBaseline: MonthlySnapshot[];
  toSelected: MonthlySnapshot[];
  /** 0–1 linear; easing applied inside lerp */
  t: number;
};

type Props = {
  baselineTimeline: MonthlySnapshot[];
  selectedTimeline: MonthlySnapshot[];
  /** Display strings, e.g. "March 2031" */
  baselineDebtFreeLabel: string;
  scenarioDebtFreeLabel: string;
  monthsSaved: number;
  interestSaved: number;
  /** Minimal mode for calm screens: no tooltip, no end markers/legend, less text. */
  minimal?: boolean;
  /** Morph paths between two timeline pairs (Strategy recalc). */
  timelineBlend?: ScenarioChartTimelineBlend;
};

export const ScenarioComparisonChart: React.FC<Props> = ({
  baselineTimeline,
  selectedTimeline,
  baselineDebtFreeLabel,
  scenarioDebtFreeLabel,
  monthsSaved,
  interestSaved,
  minimal = false,
  timelineBlend,
}) => {
  const [width, setWidth] = useState(320);
  const [tooltip, setTooltip] = useState<{
    month: number;
    baselineBal: number;
    scenarioBal: number;
  } | null>(null);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setWidth(w);
  };

  const plotData = useMemo(() => {
    const baseTl =
      timelineBlend && timelineBlend.t < 1
        ? lerpTimelines(
            timelineBlend.fromBaseline,
            timelineBlend.toBaseline,
            timelineBlend.t
          )
        : baselineTimeline;
    const selTl =
      timelineBlend && timelineBlend.t < 1
        ? lerpTimelines(
            timelineBlend.fromSelected,
            timelineBlend.toSelected,
            timelineBlend.t
          )
        : selectedTimeline;

    const yMax = maxAcross([baseTl, selTl]);
    const bLast = baseTl[baseTl.length - 1];
    const sLast = selTl[selTl.length - 1];
    const endB = bLast?.month ?? 0;
    const endS = sLast?.month ?? 0;
    const maxEnd = Math.max(endB, endS, 1);
    const domainMax = Math.max(Math.ceil(maxEnd * 1.1), 1);
    const plotW = Math.max(width - Y_GUTTER, 80);
    const xAt = (month: number) => (month / domainMax) * plotW;
    const yAt = (balance: number) =>
      PLOT_HEIGHT - (balance / yMax) * PLOT_HEIGHT;

    const basePts = baseTl
      .filter((s) => s.month <= domainMax)
      .map((s) => `${xAt(s.month)},${yAt(s.totalBalance)}`)
      .join(' ');
    const selPts = selTl
      .filter((s) => s.month <= domainMax)
      .map((s) => `${xAt(s.month)},${yAt(s.totalBalance)}`)
      .join(' ');

    const baseEnd = bLast
      ? { x: xAt(Math.min(bLast.month, domainMax)), y: yAt(bLast.totalBalance) }
      : null;
    const selEnd = sLast
      ? { x: xAt(Math.min(sLast.month, domainMax)), y: yAt(sLast.totalBalance) }
      : null;

    const areaD = buildAreaPathD(
      domainMax,
      plotW,
      PLOT_HEIGHT,
      yAt,
      xAt,
      baseTl,
      selTl
    );

    const diffLabelX = Math.min(plotW * 0.5, plotW - 56);
    const diffLabelY = Math.max(18, Math.min(baseEnd?.y ?? 40, selEnd?.y ?? 40) - 8);

    return {
      yMax,
      domainMax,
      plotW,
      basePts,
      selPts,
      baseEnd,
      selEnd,
      areaD,
      xAt,
      yAt,
      diffLabelX,
      diffLabelY,
    };
  }, [baselineTimeline, selectedTimeline, timelineBlend, width]);

  const {
    yMax,
    domainMax,
    plotW,
    basePts,
    selPts,
    baseEnd,
    selEnd,
    areaD,
    diffLabelX,
    diffLabelY,
  } = plotData;

  const showSooner = monthsSaved >= 1;
  const interestLine =
    interestSaved > 0.5
      ? `About £${Math.round(interestSaved)} less interest than current plan`
      : interestSaved < -0.5
        ? `About £${Math.round(Math.abs(interestSaved))} more interest than current plan`
        : 'Similar interest to current plan';

  if (baselineTimeline.length < 2 || selectedTimeline.length < 2) {
    return (
      <View onLayout={onLayout} style={{ paddingVertical: theme.spacing.md }}>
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
      {!minimal ? (
        <Text
          style={{
            fontSize: 13,
            fontWeight: '600',
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.sm,
          }}
        >
          Total debt over time
        </Text>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
        <View
          style={{
            width: Y_GUTTER,
            height: PLOT_HEIGHT,
            justifyContent: 'space-between',
            paddingRight: 6,
          }}
        >
          <Text
            style={{ fontSize: 10, color: theme.colors.textMuted }}
            numberOfLines={1}
          >
            {formatK(yMax)}
          </Text>
          <Text
            style={{ fontSize: 10, color: theme.colors.textMuted }}
            numberOfLines={1}
          >
            £0
          </Text>
        </View>
        <Pressable
          style={{ width: plotW }}
          onPress={
            minimal
              ? undefined
              : (e) => {
                  const x = e.nativeEvent.locationX;
                  if (x < 0 || x > plotW || plotW <= 0) return;
                  const month = Math.round((x / plotW) * domainMax);
                  const clamped = Math.max(
                    0,
                    Math.min(month, Math.floor(domainMax))
                  );
                  const baseTl =
                    timelineBlend && timelineBlend.t < 1
                      ? lerpTimelines(
                          timelineBlend.fromBaseline,
                          timelineBlend.toBaseline,
                          timelineBlend.t
                        )
                      : baselineTimeline;
                  const selTl =
                    timelineBlend && timelineBlend.t < 1
                      ? lerpTimelines(
                          timelineBlend.fromSelected,
                          timelineBlend.toSelected,
                          timelineBlend.t
                        )
                      : selectedTimeline;
                  setTooltip({
                    month: clamped,
                    baselineBal: balanceAtMonth(baseTl, clamped),
                    scenarioBal: balanceAtMonth(selTl, clamped),
                  });
                }
          }
        >
          <Svg width={plotW} height={PLOT_HEIGHT}>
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
            {[0.25, 0.5, 0.75].map((t) => (
              <Line
                key={t}
                x1={0}
                y1={PLOT_HEIGHT * (1 - t)}
                x2={plotW}
                y2={PLOT_HEIGHT * (1 - t)}
                stroke={theme.colors.border}
                strokeWidth={1}
                opacity={0.45}
              />
            ))}
            {areaD ? (
              <Path
                d={areaD}
                fill={theme.colors.tintPrimary}
                fillOpacity={0.45}
              />
            ) : null}
            <Polyline
              points={basePts}
              fill="none"
              stroke={BASELINE_STROKE}
              strokeWidth={2}
              strokeDasharray="6 5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <Polyline
              points={selPts}
              fill="none"
              stroke={theme.colors.primary}
              strokeWidth={2.75}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {!minimal && baseEnd && (
              <Circle
                cx={baseEnd.x}
                cy={baseEnd.y}
                r={5}
                fill={theme.colors.surface}
                stroke={BASELINE_STROKE}
                strokeWidth={2}
              />
            )}
            {!minimal && selEnd && (
              <Circle
                cx={selEnd.x}
                cy={selEnd.y}
                r={6}
                fill={theme.colors.primary}
                stroke={theme.colors.surface}
                strokeWidth={2}
              />
            )}
            {!minimal && showSooner ? (
              <SvgText
                x={diffLabelX}
                y={diffLabelY}
                fill={theme.colors.primary}
                fontSize={11}
                fontWeight="700"
                textAnchor="middle"
              >
                {`${Math.round(monthsSaved)} mo sooner`}
              </SvgText>
            ) : null}
          </Svg>
        </Pressable>
      </View>

      <View
        style={{
          marginLeft: Y_GUTTER,
          flexDirection: 'row',
          justifyContent: 'space-between',
          marginTop: 6,
        }}
      >
        <Text style={{ fontSize: 10, color: theme.colors.textMuted }}>0</Text>
        <Text style={{ fontSize: 10, color: theme.colors.textMuted }}>
          {Math.round(domainMax / 2)} mo
        </Text>
        <Text style={{ fontSize: 10, color: theme.colors.textMuted }}>
          {Math.round(domainMax)} mo
        </Text>
      </View>

      {!minimal && baseEnd && selEnd ? (
        <View style={{ marginTop: theme.spacing.md, marginLeft: Y_GUTTER }}>
          <Text style={{ fontSize: 12, color: theme.colors.textSecondary }}>
            <Text style={{ color: theme.colors.textMuted }}>Current plan — </Text>
            Debt free: {baselineDebtFreeLabel}
          </Text>
          <Text
            style={{
              fontSize: 12,
              color: theme.colors.textPrimary,
              fontWeight: '600',
              marginTop: 4,
            }}
          >
            <Text style={{ color: theme.colors.textSecondary, fontWeight: '400' }}>
              Selected scenario —{' '}
            </Text>
            Debt free: {scenarioDebtFreeLabel}
          </Text>
        </View>
      ) : null}

      {!minimal ? (
        <View
          style={{
            marginTop: theme.spacing.md,
            paddingTop: theme.spacing.sm,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: '600',
              color: theme.colors.textPrimary,
            }}
          >
            {showSooner
              ? `${Math.round(monthsSaved)} month${Math.round(monthsSaved) === 1 ? '' : 's'} sooner`
              : Math.round(monthsSaved) <= -1
                ? `${Math.abs(Math.round(monthsSaved))} month${Math.round(monthsSaved) === -1 ? '' : 's'} longer`
                : 'Similar payoff timing'}
          </Text>
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textSecondary,
              marginTop: 4,
            }}
          >
            {interestLine}
          </Text>
        </View>
      ) : null}

      {!minimal ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginTop: theme.spacing.md,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              marginRight: 12,
            }}
          >
            <View
              style={{
                width: 22,
                height: 3,
                borderRadius: 1,
                marginRight: 6,
                backgroundColor: BASELINE_STROKE,
                opacity: 0.9,
              }}
            />
            <Text
              style={{ ...theme.typography.caption, color: theme.colors.textPrimary }}
            >
              Current plan
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 22,
                height: 3,
                borderRadius: 1,
                marginRight: 6,
                backgroundColor: theme.colors.primary,
              }}
            />
            <Text
              style={{ ...theme.typography.caption, color: theme.colors.textPrimary }}
            >
              Selected scenario
            </Text>
          </View>
        </View>
      ) : null}

      {!minimal ? (
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginTop: theme.spacing.sm,
          }}
        >
          Tap the chart to see approximate balance at a month. Illustrative model — uses the balances, APRs, and minimums you’ve entered.
        </Text>
      ) : (
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginTop: theme.spacing.xs,
            lineHeight: 18,
          }}
        >
          Solid: your approach · Dashed: minimums only · Illustrative model — not a forecast.
        </Text>
      )}

      {!minimal && tooltip ? (
        <View
          style={{
            marginTop: theme.spacing.sm,
            padding: theme.spacing.sm,
            backgroundColor: theme.colors.surfaceMuted,
            borderRadius: theme.radius.button,
          }}
        >
          <Text style={{ ...theme.typography.caption, color: theme.colors.textPrimary }}>
            Month ~{tooltip.month}
          </Text>
          <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: 4 }}>
            Current plan: £{tooltip.baselineBal.toFixed(0)} · Your plan: £
            {tooltip.scenarioBal.toFixed(0)}
          </Text>
          <Text
            onPress={() => setTooltip(null)}
            style={{
              ...theme.typography.caption,
              color: theme.colors.primary,
              marginTop: 6,
              fontWeight: '600',
            }}
          >
            Dismiss
          </Text>
        </View>
      ) : null}
    </View>
  );
};
