import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  LayoutChangeEvent,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Line, Path, Polyline } from 'react-native-svg';
import {
  monthsSoonerWithAction,
  payoffMonthIndex,
  simulateCreditCardPaths,
  type CreditCardPathSimInput,
  type CreditCardPromoPayoffAnalysis,
} from '@debtwise/core';
import { sanitiseMoneyInput } from '../debt/detectedDebt';
import { theme } from '../ui/theme';

const CHART_HEIGHT = 168;
const CHART_PAD = { left: 44, right: 10, top: 10, bottom: 26 } as const;

type Props = {
  simDebt: CreditCardPathSimInput;
  promoOutlook: CreditCardPromoPayoffAnalysis | null;
  asOf?: Date;
  /** Increment to run a subtle opacity nudge (e.g. after balance-type change). */
  visualPulseKey?: number;
};

function addMonthsForLabel(from: Date, months: number): string {
  const d = new Date(from.getTime());
  d.setMonth(d.getMonth() + months);
  return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

function formatGbp(n: number): string {
  return `£${n.toFixed(0)}`;
}

export function CreditCardPathComparisonChart({
  simDebt,
  promoOutlook,
  asOf = new Date(),
  visualPulseKey = 0,
}: Props) {
  const [plotW, setPlotW] = useState(0);
  const shellOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (visualPulseKey <= 0) return;
    shellOpacity.setValue(1);
    Animated.sequence([
      Animated.timing(shellOpacity, {
        toValue: 0.92,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(shellOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [visualPulseKey, shellOpacity]);
  // Off by default: a 0% balance transfer is a hypothetical action, not the
  // user’s current plan. The toggle must be an explicit opt-in so we never
  // frame "with transfer" as the default recommendation.
  const [includeTransfer, setIncludeTransfer] = useState(false);
  // Fee / length were hidden behind an “Advanced” disclosure before, but they
  // are the numbers that most affect the outcome. Surface them whenever the
  // transfer path is switched on.
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [feeStr, setFeeStr] = useState('4.99');
  const [durationStr, setDurationStr] = useState('18');

  useEffect(() => {
    setFeeStr(
      String(simDebt.balanceTransferFeePercent ?? 4.99)
    );
    setDurationStr(
      String(
        simDebt.balanceTransferDurationMonths ??
          simDebt.balanceTransferPromoMonths ??
          18
      )
    );
  }, [
    simDebt.balanceTransferFeePercent,
    simDebt.balanceTransferPromoMonths,
    simDebt.balanceTransferDurationMonths,
    simDebt.balance,
    simDebt.interestFreeUntil,
  ]);

  const feeNum = Math.min(
    100,
    Math.max(0, parseFloat(feeStr.replace(',', '.')) || 0)
  );
  const durationNum = Math.max(
    1,
    Math.min(120, Math.floor(parseFloat(durationStr.replace(/[^0-9.]/g, '')) || 18))
  );

  const result = useMemo(
    () =>
      simulateCreditCardPaths(simDebt, asOf, {
        includeBalanceTransfer: includeTransfer,
        feePercent: feeNum,
        durationMonths: durationNum,
      }),
    [simDebt, asOf, includeTransfer, feeNum, durationNum]
  );

  const sooner = useMemo(
    () => monthsSoonerWithAction(result.baseline, result.action),
    [result]
  );

  const geometry = useMemo(() => {
    const w = Math.max(1, plotW);
    const innerH = CHART_HEIGHT - CHART_PAD.top - CHART_PAD.bottom;
    const innerW = Math.max(1, w - CHART_PAD.right);
    const { baseline, action } = result;
    const n = Math.max(baseline.length, 1);
    const maxBal = Math.max(
      1,
      ...baseline.map((s) => s.balance),
      ...action.map((s) => s.balance)
    );

    const xAt = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * innerW);
    const yAt = (bal: number) =>
      CHART_PAD.top + (1 - Math.min(bal, maxBal) / maxBal) * innerH;

    const baselinePts = baseline
      .map((s, i) => `${xAt(i).toFixed(2)},${yAt(s.balance).toFixed(2)}`)
      .join(' ');
    const actionPts = action
      .map((s, i) => `${xAt(i).toFixed(2)},${yAt(s.balance).toFixed(2)}`)
      .join(' ');

    let fillD = '';
    if (includeTransfer && baseline.length === action.length) {
      const parts: string[] = [];
      for (let i = 0; i < baseline.length; i++) {
        const x = xAt(i);
        const yb = yAt(baseline[i]!.balance);
        parts.push(`${x.toFixed(2)},${yb.toFixed(2)}`);
      }
      for (let i = action.length - 1; i >= 0; i--) {
        const x = xAt(i);
        const ya = yAt(action[i]!.balance);
        parts.push(`${x.toFixed(2)},${ya.toFixed(2)}`);
      }
      if (parts.length) {
        fillD = `M ${parts.join(' L ')} Z`;
      }
    }

    const promoEndIdx = baseline.findIndex((s) => s.event === '0% period ends');
    const transferIdx = action.findIndex((s) => s.event === 'Balance transfer applied');
    const bPay = payoffMonthIndex(baseline);
    const aPay = payoffMonthIndex(action);

    return {
      innerW,
      innerH,
      maxBal,
      baselinePts,
      actionPts,
      fillD,
      xAt,
      yAt,
      promoEndIdx,
      transferIdx,
      bPay,
      aPay,
    };
  }, [result, plotW, includeTransfer]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - plotW) > 1) setPlotW(w);
  };

  const aboveCopy = (() => {
    if (promoOutlook?.kind === 'promo_active') {
      const m = Math.max(1, Math.ceil(promoOutlook.monthsUntilPromoEnds));
      return `Your 0% period ends in about ${m} month${m === 1 ? '' : 's'}.`;
    }
    if (promoOutlook?.kind === 'promo_elapsed') {
      return 'Your saved 0% end date has passed — the chart uses your revert APR.';
    }
    return 'No interest-free period saved — both paths use your APR after month 0.';
  })();

  const balancePositive = simDebt.balance > 0.01;
  const minPositive = simDebt.minimumPayment > 0.01;

  if (!balancePositive) {
    return (
      <View style={{ marginTop: theme.spacing.md }}>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            lineHeight: 20,
          }}
        >
          Add a balance to see how minimum payments play out over time.
        </Text>
      </View>
    );
  }

  if (!minPositive) {
    return (
      <View style={{ marginTop: theme.spacing.md }}>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            lineHeight: 20,
          }}
        >
          Add a minimum payment to run this comparison.
        </Text>
      </View>
    );
  }

  return (
    <Animated.View style={{ marginTop: theme.spacing.md, opacity: shellOpacity }}>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textSecondary,
          marginBottom: theme.spacing.sm,
          lineHeight: 20,
        }}
      >
        {aboveCopy}
      </Text>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: theme.spacing.xs,
        }}
      >
        <Text
          style={{ flex: 1, ...theme.typography.body, color: theme.colors.textPrimary }}
        >
          Model a balance transfer
        </Text>
        <Switch
          value={includeTransfer}
          onValueChange={setIncludeTransfer}
          trackColor={{ true: theme.colors.tintPrimaryStrong }}
          thumbColor={theme.colors.surface}
          accessibilityLabel="Include a balance transfer in the comparison"
        />
      </View>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textMuted,
          marginBottom: theme.spacing.sm,
          lineHeight: 18,
        }}
      >
        Off by default. Turn on to see a hypothetical 0% transfer — subject to a credit check and the issuer’s limit.
      </Text>

      {includeTransfer ? (
        <View
          style={{
            backgroundColor: theme.colors.surfaceMuted,
            borderRadius: theme.radius.button,
            padding: theme.spacing.sm,
            marginBottom: theme.spacing.sm,
          }}
        >
          <Text
            style={{
              ...theme.typography.caption,
              fontWeight: '700',
              color: theme.colors.textPrimary,
              marginBottom: 6,
            }}
          >
            Transfer fee & length (most people see 2.9%–5% fees and 12–24 months)
          </Text>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              marginBottom: 6,
            }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                width: 110,
              }}
            >
              Transfer fee (%)
            </Text>
            <TextInput
              value={feeStr}
              onChangeText={(t) => setFeeStr(sanitiseMoneyInput(t))}
              keyboardType="decimal-pad"
              accessibilityLabel="Transfer fee percentage"
              style={{
                ...theme.field,
                flex: 1,
                fontSize: theme.typography.body.fontSize,
                color: theme.colors.textPrimary,
              }}
              placeholder="4.99"
              placeholderTextColor={theme.colors.textMuted}
            />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                width: 110,
              }}
            >
              0% length (mo)
            </Text>
            <TextInput
              value={durationStr}
              onChangeText={(t) => setDurationStr(t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              accessibilityLabel="Zero percent promotional length in months"
              style={{
                ...theme.field,
                flex: 1,
                fontSize: theme.typography.body.fontSize,
                color: theme.colors.textPrimary,
              }}
              placeholder="18"
              placeholderTextColor={theme.colors.textMuted}
            />
          </View>
          <TouchableOpacity
            onPress={() => setShowAdvanced((v) => !v)}
            accessibilityRole="button"
            style={{ marginTop: 6 }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.primary,
                fontWeight: '600',
              }}
            >
              {showAdvanced ? 'Hide guidance' : 'Why these numbers matter'}
            </Text>
          </TouchableOpacity>
          {showAdvanced ? (
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                marginTop: 4,
                lineHeight: 18,
              }}
            >
              A higher fee or shorter promo cuts the benefit quickly. If your repayment plan can’t clear the balance before month {durationNum}, interest resumes at your card’s standard rate.
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', marginBottom: 4 }}>
        <View
          style={{
            width: CHART_PAD.left,
            height: CHART_HEIGHT,
            justifyContent: 'space-between',
            paddingRight: 6,
            paddingTop: CHART_PAD.top,
            paddingBottom: CHART_PAD.bottom,
          }}
        >
          <Text
            style={{ fontSize: 10, color: theme.colors.textMuted, textAlign: 'right' }}
            numberOfLines={1}
          >
            {formatGbp(geometry.maxBal)}
          </Text>
          <Text
            style={{ fontSize: 10, color: theme.colors.textMuted, textAlign: 'right' }}
            numberOfLines={1}
          >
            £0
          </Text>
        </View>
        <View style={{ flex: 1 }} onLayout={onLayout}>
          <Svg width={Math.max(plotW, 1)} height={CHART_HEIGHT}>
            <Line
              x1={0}
              y1={CHART_HEIGHT - CHART_PAD.bottom}
              x2={Math.max(1, plotW - CHART_PAD.right)}
              y2={CHART_HEIGHT - CHART_PAD.bottom}
              stroke={theme.colors.border}
              strokeWidth={1}
            />
            {geometry.fillD ? (
              <Path
                d={geometry.fillD}
                fill={theme.colors.tintPrimary}
                fillOpacity={0.55}
              />
            ) : null}
            <Polyline
              points={geometry.baselinePts}
              fill="none"
              stroke={theme.colors.chartBaselineLine}
              strokeWidth={2}
              strokeDasharray="6 5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {includeTransfer ? (
              <Polyline
                points={geometry.actionPts}
                fill="none"
                stroke={theme.colors.chartStrategyLine}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
          </Svg>
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View
            style={{
              width: 14,
              height: 3,
              backgroundColor: theme.colors.chartBaselineLine,
              marginRight: 6,
              opacity: 0.85,
            }}
          />
          <Text style={{ fontSize: 12, color: theme.colors.textSecondary }}>
            No transfer
          </Text>
        </View>
        {includeTransfer ? (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 14,
                height: 3,
                backgroundColor: theme.colors.chartStrategyLine,
                marginRight: 6,
              }}
            />
            <Text style={{ fontSize: 12, color: theme.colors.textSecondary }}>
              With transfer
            </Text>
          </View>
        ) : null}
      </View>

      {geometry.promoEndIdx >= 0 ? (
        <Text style={{ fontSize: 11, color: theme.colors.textMuted, marginBottom: 2 }}>
          · 0% period ends (month {geometry.promoEndIdx})
        </Text>
      ) : null}
      {includeTransfer && geometry.transferIdx >= 0 ? (
        <Text style={{ fontSize: 11, color: theme.colors.textMuted, marginBottom: 2 }}>
          · Balance transfer — fee applied (month {geometry.transferIdx})
        </Text>
      ) : null}
      {geometry.bPay != null ? (
        <Text style={{ fontSize: 11, color: theme.colors.textMuted, marginBottom: 2 }}>
          · Paid off (no transfer): ~{addMonthsForLabel(asOf, geometry.bPay)}
        </Text>
      ) : null}
      {includeTransfer && geometry.aPay != null ? (
        <Text style={{ fontSize: 11, color: theme.colors.textMuted, marginBottom: 2 }}>
          · Paid off (with transfer): ~{addMonthsForLabel(asOf, geometry.aPay)}
        </Text>
      ) : null}

      {includeTransfer && sooner != null && sooner > 0 ? (
        <Text
          style={{
            fontSize: 13,
            fontWeight: '600',
            color: theme.colors.primary,
            marginTop: theme.spacing.xs,
            marginBottom: theme.spacing.sm,
          }}
        >
          Modelled: about {sooner} month{sooner === 1 ? '' : 's'} sooner — if you qualify and clear the balance on time.
        </Text>
      ) : null}

      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textMuted,
          lineHeight: 20,
        }}
      >
        If no action is taken after the promo, interest can grow what you owe — the dashed
        line shows that path. This is a simplified model, not advice.
      </Text>
    </Animated.View>
  );
}
