import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Pressable,
  Text,
  View,
} from 'react-native';
import Svg, { Path, Line as SvgLine, Text as SvgText } from 'react-native-svg';
import type { MonthlySnapshot } from '@debtwise/core';
import { theme } from '../ui/theme';

/**
 * ScenarioDecisionVisual — decision-first comparison for the Strategy screen.
 *
 * Replaces the previous dual-line time-series chart. Surfaces exactly the two
 * decisions a user is actually making:
 *   1. How much sooner will I be debt-free?
 *   2. How much less interest will I pay?
 *
 * Structure:
 *   • Impact badge (headline change for the selected scenario)
 *   • Timeline bars (current plan vs selected scenario — months to debt-free)
 *   • Interest bars  (current plan vs selected scenario — total interest)
 *   • "See payoff path" toggle → simplified descending curves (no growth lines)
 *
 * The bars use Animated width interpolation so tapping a scenario card feels
 * like a direct manipulation, not a page reload. All copy is hedged ("About",
 * "Illustrative model") to stay within Consumer-Duty-safe language.
 */

type Props = {
  currentMonthsToPayoff: number;
  currentTotalInterest: number;
  currentDebtFreeLabel: string;
  scenarioMonthsToPayoff: number;
  scenarioTotalInterest: number;
  scenarioDebtFreeLabel: string;
  monthsSaved: number;
  interestSaved: number;
  scenarioLabel?: string;
  baselineTimeline?: MonthlySnapshot[];
  scenarioTimeline?: MonthlySnapshot[];
};

const BAR_HEIGHT = 22;
const BAR_MIN_WIDTH = 6;
const PAYOFF_HEIGHT = 140;
const PAYOFF_GUTTER = 40;

function formatMoney(n: number): string {
  const v = Math.max(0, Math.round(n));
  return `£${v.toLocaleString('en-GB')}`;
}

function formatMoneyK(n: number): string {
  const v = Math.round(n);
  if (v >= 1000) return `£${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return `£${v}`;
}

function monthWord(n: number): string {
  return Math.abs(Math.round(n)) === 1 ? 'month' : 'months';
}

/** Convert a raw balance timeline to a monotonically descending path. We only
 *  ever want to show "balance coming down" in the optional payoff visual —
 *  showing growth (e.g. during 0% promos with interest accruing later) is
 *  counter-productive in a calm decision UI. */
function monotonicDescending(tl: MonthlySnapshot[]): { month: number; balance: number }[] {
  if (!tl || tl.length === 0) return [];
  const out: { month: number; balance: number }[] = [];
  let runningMin = tl[0].totalBalance;
  for (const s of tl) {
    if (s.totalBalance < runningMin) runningMin = s.totalBalance;
    out.push({ month: s.month, balance: runningMin });
  }
  return out;
}

function buildPathD(
  points: { month: number; balance: number }[],
  xAt: (m: number) => number,
  yAt: (b: number) => number
): string {
  if (points.length === 0) return '';
  let d = `M ${xAt(points[0].month)},${yAt(points[0].balance)}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L ${xAt(points[i].month)},${yAt(points[i].balance)}`;
  }
  return d;
}

export const ScenarioDecisionVisual: React.FC<Props> = ({
  currentMonthsToPayoff,
  currentTotalInterest,
  currentDebtFreeLabel,
  scenarioMonthsToPayoff,
  scenarioTotalInterest,
  scenarioDebtFreeLabel,
  monthsSaved,
  interestSaved,
  scenarioLabel = 'Selected scenario',
  baselineTimeline,
  scenarioTimeline,
}) => {
  const [barsTrackWidth, setBarsTrackWidth] = useState(0);
  const [showPayoffPath, setShowPayoffPath] = useState(false);

  const timelineMax = Math.max(
    1,
    currentMonthsToPayoff,
    scenarioMonthsToPayoff
  );
  const interestMax = Math.max(
    1,
    currentTotalInterest,
    scenarioTotalInterest
  );

  const currentTimelineRatio = currentMonthsToPayoff / timelineMax;
  const scenarioTimelineRatio = scenarioMonthsToPayoff / timelineMax;
  const currentInterestRatio = currentTotalInterest / interestMax;
  const scenarioInterestRatio = scenarioTotalInterest / interestMax;

  /** Drive width animations off a single 0→1 progress value per bar so the
   *  transition feels smooth and parallel when the user switches scenarios. */
  const animCurrentTime = useRef(new Animated.Value(currentTimelineRatio)).current;
  const animScenarioTime = useRef(new Animated.Value(scenarioTimelineRatio)).current;
  const animCurrentInt = useRef(new Animated.Value(currentInterestRatio)).current;
  const animScenarioInt = useRef(new Animated.Value(scenarioInterestRatio)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(animCurrentTime, {
        toValue: currentTimelineRatio,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(animScenarioTime, {
        toValue: scenarioTimelineRatio,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(animCurrentInt, {
        toValue: currentInterestRatio,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(animScenarioInt, {
        toValue: scenarioInterestRatio,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();
  }, [
    currentTimelineRatio,
    scenarioTimelineRatio,
    currentInterestRatio,
    scenarioInterestRatio,
    animCurrentTime,
    animScenarioTime,
    animCurrentInt,
    animScenarioInt,
  ]);

  const barWidthStyle = (progress: Animated.Value) => ({
    width: progress.interpolate({
      inputRange: [0, 1],
      outputRange: [BAR_MIN_WIDTH, Math.max(barsTrackWidth, BAR_MIN_WIDTH)],
      extrapolate: 'clamp' as const,
    }),
  });

  const onBarsLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setBarsTrackWidth(w);
  };

  const impactTone: 'positive' | 'neutral' | 'negative' = useMemo(() => {
    if (monthsSaved >= 1 || interestSaved >= 1) return 'positive';
    if (monthsSaved <= -1 || interestSaved <= -1) return 'negative';
    return 'neutral';
  }, [monthsSaved, interestSaved]);

  const impactBg =
    impactTone === 'positive'
      ? theme.colors.tintSuccess
      : impactTone === 'negative'
        ? theme.colors.tintWarning
        : theme.colors.surfaceMuted;
  const impactBorder =
    impactTone === 'positive'
      ? theme.colors.primary
      : impactTone === 'negative'
        ? '#D97706'
        : theme.colors.borderStrong;

  const monthsLine = (() => {
    const m = Math.round(monthsSaved);
    if (m >= 1) return `${m} ${monthWord(m)} sooner`;
    if (m <= -1) return `${Math.abs(m)} ${monthWord(m)} longer`;
    return 'Similar payoff timing';
  })();

  const interestLine = (() => {
    const i = Math.round(interestSaved);
    if (i >= 1) return `~${formatMoney(i)} less interest`;
    if (i <= -1) return `~${formatMoney(Math.abs(i))} more interest`;
    return 'Similar interest';
  })();

  return (
    <View>
      {/* Impact badge — headline change for the currently selected scenario. */}
      <View
        accessible
        accessibilityRole="summary"
        accessibilityLabel={`Impact of ${scenarioLabel}: ${monthsLine}, ${interestLine}`}
        style={{
          padding: theme.spacing.md,
          borderRadius: theme.radius.card,
          backgroundColor: impactBg,
          borderLeftWidth: 3,
          borderLeftColor: impactBorder,
          marginBottom: theme.spacing.md,
        }}
      >
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            fontWeight: '600',
            textTransform: 'uppercase',
            letterSpacing: 0.5,
            marginBottom: 4,
          }}
        >
          {scenarioLabel}
        </Text>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'baseline',
          }}
        >
          <Text
            style={{
              fontSize: 20,
              fontWeight: '700',
              color: theme.colors.textPrimary,
              marginRight: 10,
            }}
          >
            {monthsLine}
          </Text>
          <Text
            style={{
              fontSize: 16,
              fontWeight: '600',
              color: theme.colors.textSecondary,
            }}
          >
            · {interestLine}
          </Text>
        </View>
      </View>

      {/* Timeline comparison — how long until debt-free. */}
      <BarComparisonBlock
        heading="Debt-free timeline"
        tone="time"
        onBarsLayout={onBarsLayout}
        currentLabel="Current plan"
        currentValue={`${Math.max(0, Math.round(currentMonthsToPayoff))} ${monthWord(currentMonthsToPayoff)}`}
        currentSub={currentDebtFreeLabel}
        currentWidthStyle={barWidthStyle(animCurrentTime)}
        scenarioLabel={scenarioLabel}
        scenarioValue={`${Math.max(0, Math.round(scenarioMonthsToPayoff))} ${monthWord(scenarioMonthsToPayoff)}`}
        scenarioSub={scenarioDebtFreeLabel}
        scenarioWidthStyle={barWidthStyle(animScenarioTime)}
      />

      {/* Interest comparison — how much interest will be paid over the plan. */}
      <BarComparisonBlock
        heading="Estimated interest"
        tone="interest"
        currentLabel="Current plan"
        currentValue={formatMoneyK(currentTotalInterest)}
        currentSub={`Total over ${Math.max(0, Math.round(currentMonthsToPayoff))} ${monthWord(currentMonthsToPayoff)}`}
        currentWidthStyle={barWidthStyle(animCurrentInt)}
        scenarioLabel={scenarioLabel}
        scenarioValue={formatMoneyK(scenarioTotalInterest)}
        scenarioSub={`Total over ${Math.max(0, Math.round(scenarioMonthsToPayoff))} ${monthWord(scenarioMonthsToPayoff)}`}
        scenarioWidthStyle={barWidthStyle(animScenarioInt)}
      />

      {/* Optional expandable — only if we have timelines to draw from. */}
      {baselineTimeline && baselineTimeline.length > 1 &&
      scenarioTimeline && scenarioTimeline.length > 1 ? (
        <View style={{ marginTop: theme.spacing.xs }}>
          <Pressable
            onPress={() => setShowPayoffPath((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showPayoffPath }}
            accessibilityLabel={
              showPayoffPath ? 'Hide payoff path' : 'See payoff path'
            }
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingVertical: 8,
            }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.primary,
                fontWeight: '600',
              }}
            >
              {showPayoffPath ? 'Hide payoff path' : 'See payoff path'}
            </Text>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.primary,
                fontWeight: '700',
                marginLeft: 6,
              }}
            >
              {showPayoffPath ? '▴' : '▾'}
            </Text>
          </Pressable>
          {showPayoffPath ? (
            <PayoffPath
              baselineTimeline={baselineTimeline}
              scenarioTimeline={scenarioTimeline}
              scenarioLabel={scenarioLabel}
            />
          ) : null}
        </View>
      ) : null}

      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textMuted,
          marginTop: theme.spacing.sm,
          lineHeight: 18,
        }}
      >
        Illustrative model — uses the balances, APRs, and minimums you’ve
        entered. Tap a scenario above to update.
      </Text>
    </View>
  );
};

const BarComparisonBlock: React.FC<{
  heading: string;
  tone: 'time' | 'interest';
  onBarsLayout?: (e: LayoutChangeEvent) => void;
  currentLabel: string;
  currentValue: string;
  currentSub: string;
  currentWidthStyle: { width: Animated.AnimatedInterpolation<string | number> };
  scenarioLabel: string;
  scenarioValue: string;
  scenarioSub: string;
  scenarioWidthStyle: { width: Animated.AnimatedInterpolation<string | number> };
}> = ({
  heading,
  onBarsLayout,
  currentLabel,
  currentValue,
  currentSub,
  currentWidthStyle,
  scenarioLabel,
  scenarioValue,
  scenarioSub,
  scenarioWidthStyle,
}) => {
  return (
    <View style={{ marginBottom: theme.spacing.md }}>
      <Text
        style={{
          fontSize: 13,
          fontWeight: '700',
          color: theme.colors.textPrimary,
          marginBottom: theme.spacing.sm,
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        }}
      >
        {heading}
      </Text>
      <BarRow
        label={currentLabel}
        value={currentValue}
        sub={currentSub}
        widthStyle={currentWidthStyle}
        color={theme.colors.borderStrong}
        emphasis={false}
        onTrackLayout={onBarsLayout}
      />
      <BarRow
        label={scenarioLabel}
        value={scenarioValue}
        sub={scenarioSub}
        widthStyle={scenarioWidthStyle}
        color={theme.colors.primary}
        emphasis
      />
    </View>
  );
};

const BarRow: React.FC<{
  label: string;
  value: string;
  sub: string;
  widthStyle: { width: Animated.AnimatedInterpolation<string | number> };
  color: string;
  emphasis: boolean;
  onTrackLayout?: (e: LayoutChangeEvent) => void;
}> = ({ label, value, sub, widthStyle, color, emphasis, onTrackLayout }) => {
  return (
    <View style={{ marginBottom: theme.spacing.sm }}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          marginBottom: 4,
        }}
      >
        <Text
          style={{
            ...theme.typography.caption,
            color: emphasis
              ? theme.colors.textPrimary
              : theme.colors.textSecondary,
            fontWeight: emphasis ? '700' : '500',
          }}
        >
          {label}
        </Text>
        <Text
          style={{
            fontSize: emphasis ? 16 : 14,
            fontWeight: '700',
            color: emphasis
              ? theme.colors.textPrimary
              : theme.colors.textSecondary,
          }}
        >
          {value}
        </Text>
      </View>
      <View
        onLayout={onTrackLayout}
        style={{
          height: BAR_HEIGHT,
          backgroundColor: theme.colors.surfaceMuted,
          borderRadius: BAR_HEIGHT / 2,
          overflow: 'hidden',
        }}
      >
        <Animated.View
          style={[
            {
              height: BAR_HEIGHT,
              borderRadius: BAR_HEIGHT / 2,
              backgroundColor: color,
            },
            widthStyle,
          ]}
        />
      </View>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textMuted,
          marginTop: 4,
          fontSize: 12,
        }}
      >
        {sub}
      </Text>
    </View>
  );
};

const PayoffPath: React.FC<{
  baselineTimeline: MonthlySnapshot[];
  scenarioTimeline: MonthlySnapshot[];
  scenarioLabel: string;
}> = ({ baselineTimeline, scenarioTimeline, scenarioLabel }) => {
  const [width, setWidth] = useState(320);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setWidth(w);
  };

  const plotData = useMemo(() => {
    const basePts = monotonicDescending(baselineTimeline);
    const selPts = monotonicDescending(scenarioTimeline);
    const endM = Math.max(
      basePts[basePts.length - 1]?.month ?? 0,
      selPts[selPts.length - 1]?.month ?? 0,
      1
    );
    const startBal = Math.max(
      basePts[0]?.balance ?? 0,
      selPts[0]?.balance ?? 0,
      1
    );
    const plotW = Math.max(width - PAYOFF_GUTTER, 80);
    const xAt = (m: number) => (m / endM) * plotW;
    const yAt = (b: number) =>
      Math.max(0, PAYOFF_HEIGHT - (b / startBal) * PAYOFF_HEIGHT);
    return {
      baseD: buildPathD(basePts, xAt, yAt),
      selD: buildPathD(selPts, xAt, yAt),
      endM,
      startBal,
      plotW,
    };
  }, [baselineTimeline, scenarioTimeline, width]);

  return (
    <View
      onLayout={onLayout}
      style={{
        marginTop: theme.spacing.xs,
        paddingTop: theme.spacing.sm,
        paddingBottom: theme.spacing.xs,
      }}
    >
      <View style={{ flexDirection: 'row' }}>
        <View
          style={{
            width: PAYOFF_GUTTER,
            height: PAYOFF_HEIGHT,
            justifyContent: 'space-between',
            paddingRight: 6,
          }}
        >
          <Text style={{ fontSize: 10, color: theme.colors.textMuted }}>
            {formatMoneyK(plotData.startBal)}
          </Text>
          <Text style={{ fontSize: 10, color: theme.colors.textMuted }}>£0</Text>
        </View>
        <Svg width={plotData.plotW} height={PAYOFF_HEIGHT}>
          <SvgLine
            x1={0}
            y1={PAYOFF_HEIGHT}
            x2={plotData.plotW}
            y2={PAYOFF_HEIGHT}
            stroke={theme.colors.borderStrong}
            strokeWidth={1}
          />
          <SvgLine
            x1={0}
            y1={0}
            x2={0}
            y2={PAYOFF_HEIGHT}
            stroke={theme.colors.borderStrong}
            strokeWidth={1}
          />
          <Path
            d={plotData.baseD}
            fill="none"
            stroke={theme.colors.borderStrong}
            strokeWidth={2}
            strokeDasharray="6 5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <Path
            d={plotData.selD}
            fill="none"
            stroke={theme.colors.primary}
            strokeWidth={2.75}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <SvgText
            x={plotData.plotW - 4}
            y={PAYOFF_HEIGHT - 4}
            fill={theme.colors.textMuted}
            fontSize={10}
            textAnchor="end"
          >
            {`${Math.round(plotData.endM)} mo`}
          </SvgText>
        </Svg>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginTop: theme.spacing.xs,
          flexWrap: 'wrap',
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginRight: 14,
          }}
        >
          <View
            style={{
              width: 22,
              height: 3,
              borderRadius: 1,
              marginRight: 6,
              backgroundColor: theme.colors.borderStrong,
            }}
          />
          <Text
            style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}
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
            {scenarioLabel}
          </Text>
        </View>
      </View>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textMuted,
          marginTop: theme.spacing.xs,
          lineHeight: 18,
        }}
      >
        Simplified payoff path — we only show balance coming down, not interim
        growth. For the full month-by-month model, open a debt and scroll to
        its schedule.
      </Text>
    </View>
  );
};

export default ScenarioDecisionVisual;
