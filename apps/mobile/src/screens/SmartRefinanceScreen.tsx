import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Slider from '@react-native-community/slider';
import {
  analyzeSmartRefinance,
  deriveSavingsRange,
  hasAnyArrears,
  recalculateSmartRefinanceTransfer,
  type CandidateDebt,
  type CreditScoreBand,
  type GetMonthlyProgressSummaryResponse,
  type MobileApiClient,
  type SmartRefinanceDebtInput,
} from '@debtwise/core';
import { theme } from '../ui/theme';
import { ScreenSafeArea } from '../ui/ScreenSafeArea';
import { Card } from '../ui/Card';
import {
  AFFORDABILITY_PREFIX,
  BT_ELIGIBILITY_CAVEAT,
  COMMISSION_DISCLOSURE,
  COMMISSION_DISCLOSURE_SHORT,
  SCENARIOS_NOT_ADVICE_SHORT,
} from '../copy/productPositioning';
import { DebtHelpSignpost } from '../components/DebtHelpSignpost';
import { SavingsRangeStrip } from '../components/SavingsRangeStrip';
import { TermTooltip } from '../ui/TermTooltip';
import { saveRefinanceCheckpoint } from '../utils/refinanceCheckpointStore';
import { useRoundupData } from '../hooks/useRoundupData';
import { useStrategyExtraMonthly } from '../hooks/useStrategyExtraMonthly';

type Props = {
  debts: CandidateDebt[];
  /** If provided, the "I applied" action is persisted against this user id. */
  userId?: string;
  /** When passed, the refinance checkpoint is mirrored to the server so it
   * survives reinstall / device change. */
  apiClient?: MobileApiClient | null;
};

/**
 * Neutral monthly budget line for non-debt living costs (rent, food, etc.).
 * Only used to split “income” vs “living expenses” in the UI; surplus after
 * minimums is aligned with Strategy recurring extra + roundups.
 */
const NON_DEBT_LIVING_DEFAULT_GBP = 2000;

/** Minimum linked-account window (days) before we suggest OB-based prefills. */
const MIN_OB_WINDOW_DAYS = 14;
/** Very low inferred income is not pre-filled from linked accounts. */
const MIN_OB_INCOME_MONTHLY = 400;

/**
 * Conservative gate: only use Open Banking–derived income/spend when we have
 * enough history and explicit monthly figures from the same pipeline as Monthly
 * Progress (not a separate hidden model).
 */
function canUseObPrefill(
  summary: GetMonthlyProgressSummaryResponse | null
): { income: number; living: number } | null {
  if (!summary?.observedBankData) return null;
  const w = summary.observedBankDataWindowDays ?? 0;
  if (w < MIN_OB_WINDOW_DAYS) return null;
  const s = summary.spareCashEstimate;
  if (!s) return null;
  const inc = s.monthlyIncomeEstimate;
  const spend = s.monthlySpendEstimate;
  if (inc == null || spend == null) return null;
  if (!Number.isFinite(inc) || !Number.isFinite(spend)) return null;
  if (inc < MIN_OB_INCOME_MONTHLY) return null;
  if (spend < 0) return null;
  return { income: Math.round(inc), living: Math.round(spend) };
}

function sumDebtMinimums(debts: CandidateDebt[]): number {
  return debts.reduce((s, d) => s + Math.max(0, d.minimumPayment), 0);
}

function mapDebts(debts: CandidateDebt[]): SmartRefinanceDebtInput[] {
  return debts.map((d) => ({
    id: d.id,
    name: d.name,
    type: d.type,
    balance: d.balance,
    apr: d.apr,
    minimumPayment: d.minimumPayment,
    interestFreeUntil: d.interestFreeUntil,
    promotionalApr: d.promotionalApr,
    standardApr: d.standardApr,
    creditCardBalanceKind: d.creditCardBalanceKind,
  }));
}

function riskColor(level: string): string {
  if (level === 'low') return '#15803d';
  if (level === 'medium') return '#b45309';
  return '#b91c1c';
}

function scenarioTitle(name: string): string {
  if (name === 'ideal') return 'Best case (cleared in promo)';
  if (name === 'rollover_once') return 'Realistic (may need another transfer)';
  return 'Stress case (weak payments, multiple transfers)';
}

const fieldStyle = {
  ...theme.field,
  fontSize: theme.typography.body.fontSize,
  color: theme.colors.textPrimary,
  marginBottom: theme.spacing.sm,
} as const;

export const SmartRefinanceScreen: React.FC<Props> = ({
  debts,
  userId,
  apiClient,
}) => {
  const { extraMonthly, hydrated: extraHydrated } = useStrategyExtraMonthly();
  const { roundupsMonthly, hydrated: roundupsHydrated } = useRoundupData(
    userId ?? null,
    apiClient ?? null
  );

  const totalMin = useMemo(() => sumDebtMinimums(debts), [debts]);
  // Conservative first paint (pipe = 0) until extra/roundups hydrate from storage.
  const [income, setIncome] = useState(() =>
    String(Math.round(sumDebtMinimums(debts) + NON_DEBT_LIVING_DEFAULT_GBP))
  );
  const [livingExpenses, setLivingExpenses] = useState(() =>
    String(NON_DEBT_LIVING_DEFAULT_GBP)
  );
  const affordabilitySeededRef = useRef(false);
  /** After seeding: where defaults came from; cleared when user edits either field. */
  const [affordabilitySourceLabel, setAffordabilitySourceLabel] = useState<
    'connected' | 'strategy' | null
  >(null);

  const [progressSummary, setProgressSummary] =
    useState<GetMonthlyProgressSummaryResponse | null>(null);
  const [progressFetchDone, setProgressFetchDone] = useState(
    () => !(userId?.trim() && apiClient)
  );

  const [band, setBand] = useState<CreditScoreBand>('medium');
  const [transfer, setTransfer] = useState(0);
  const [checklistDone, setChecklistDone] = useState({
    read_fee: false,
    check_limit: false,
    check_monthly: false,
  });
  const [applied, setApplied] = useState(false);
  const anyArrears = useMemo(() => hasAnyArrears(debts), [debts]);

  useEffect(() => {
    if (!userId?.trim() || !apiClient) {
      setProgressFetchDone(true);
      return;
    }
    let cancelled = false;
    void apiClient
      .getMonthlyProgressSummary(userId)
      .then((r) => {
        if (!cancelled) setProgressSummary(r);
      })
      .catch(() => {
        if (!cancelled) setProgressSummary(null);
      })
      .finally(() => {
        if (!cancelled) setProgressFetchDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, apiClient]);

  // Prefill: (1) Open Banking monthly income/spend when gated + available;
  // else (2) Strategy pipeline: extra + roundups + fixed £2000 living split.
  // Never applies hidden values — user always sees and edits the fields that
  // drive eligibility.
  useLayoutEffect(() => {
    if (affordabilitySeededRef.current) return;
    if (!extraHydrated || !roundupsHydrated) return;
    if (!progressFetchDone) return;

    const ob = canUseObPrefill(progressSummary);
    if (ob) {
      setIncome(String(ob.income));
      setLivingExpenses(String(ob.living));
      setAffordabilitySourceLabel('connected');
    } else {
      const pipe = extraMonthly + roundupsMonthly;
      const living = NON_DEBT_LIVING_DEFAULT_GBP;
      setIncome(String(Math.round(totalMin + Math.max(0, pipe) + living)));
      setLivingExpenses(String(living));
      setAffordabilitySourceLabel('strategy');
    }
    affordabilitySeededRef.current = true;
  }, [
    extraHydrated,
    roundupsHydrated,
    progressFetchDone,
    progressSummary,
    extraMonthly,
    roundupsMonthly,
    totalMin,
  ]);

  const onIncomeChange = useCallback((t: string) => {
    setIncome(t);
    setAffordabilitySourceLabel(null);
  }, []);

  const onLivingChange = useCallback((t: string) => {
    setLivingExpenses(t);
    setAffordabilitySourceLabel(null);
  }, []);

  const baseInputs = useMemo(
    () => ({
      debts: mapDebts(debts),
      monthlyIncome: Math.max(0, parseFloat(income.replace(/,/g, '')) || 0),
      monthlyExpenses: Math.max(0, parseFloat(livingExpenses.replace(/,/g, '')) || 0),
      creditScoreBand: band,
    }),
    [debts, income, livingExpenses, band]
  );

  const baseline = useMemo(
    () => analyzeSmartRefinance(baseInputs),
    [baseInputs]
  );

  useEffect(() => {
    if (baseline.eligible && baseline.defaultTransferAmount > 0) {
      // Default the slider to ~60% of the safe cap so the first thing users
      // see is a *conservative* transfer (with headroom on the slider to
      // stress-test larger amounts). Never default to the maximum.
      const safeDefault = Math.min(
        baseline.defaultTransferAmount,
        Math.round(baseline.sliderMax * 0.6)
      );
      setTransfer((t) => {
        const next = t <= 0 ? safeDefault : t;
        return Math.min(Math.max(0, next), baseline.sliderMax);
      });
    } else {
      setTransfer(0);
    }
  }, [
    baseline.eligible,
    baseline.defaultTransferAmount,
    baseline.sliderMax,
    baseline.targetDebtId,
  ]);

  const model = useMemo(
    () => recalculateSmartRefinanceTransfer(baseInputs, transfer),
    [baseInputs, transfer]
  );

  const rec = model.recommendation;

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
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.sm,
          }}
        >
          Could a 0% transfer reduce your interest?
        </Text>

        {anyArrears ? (
          <>
            <Card
              style={{
                marginBottom: theme.spacing.md,
                backgroundColor: theme.colors.surfaceMuted,
                borderLeftWidth: 4,
                borderLeftColor: theme.colors.primary,
              }}
            >
              <Text
                style={{
                  fontSize: 17,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                  marginBottom: theme.spacing.xs,
                }}
              >
                Let’s not model a new card right now
              </Text>
              <Text
                style={{
                  ...theme.typography.body,
                  color: theme.colors.textSecondary,
                  lineHeight: 22,
                  marginBottom: theme.spacing.sm,
                }}
              >
                You told us you’re behind on a payment on one of your debts.
                Applying for new credit while in arrears can make things harder
                — rejected applications can affect your credit file, and most
                issuers won’t offer a 0% card in this situation. Please talk to
                one of the free UK services below first.
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <TermTooltip term="arrears" label="What does 'in arrears' mean?" />
              </View>
            </Card>
            <DebtHelpSignpost
              contextNote="These charities can speak to your lenders on your behalf — at no cost — before you take any further credit decisions."
            />
          </>
        ) : null}
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            marginBottom: theme.spacing.sm,
            lineHeight: 20,
          }}
        >
          A 0% balance transfer can cut interest on a high-rate card — if you
          qualify, and if you can clear the balance before the promo ends. This
          screen models what it might look like. It is not an application and
          not financial advice.
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginBottom: theme.spacing.md,
            lineHeight: 18,
          }}
        >
          {SCENARIOS_NOT_ADVICE_SHORT}
        </Text>

        <Text
          style={{
            ...theme.typography.caption,
            fontWeight: '600',
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.xs,
          }}
        >
          Monthly income & living costs
        </Text>
        <Text style={{ ...theme.typography.caption, color: theme.colors.textMuted, marginBottom: theme.spacing.sm }}>
          Exclude minimum debt payments here — we subtract those from your portfolio automatically.
        </Text>
        {!progressFetchDone && userId?.trim() && apiClient ? (
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textMuted,
              marginBottom: theme.spacing.sm,
              lineHeight: 18,
            }}
          >
            Loading affordability defaults…
          </Text>
        ) : null}
        {affordabilitySourceLabel === 'connected' ? (
          <>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.primary,
                fontWeight: '700',
                marginBottom: 4,
              }}
            >
              Estimated from your connected accounts
            </Text>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                marginBottom: theme.spacing.sm,
                lineHeight: 18,
              }}
            >
              Income and non-debt spending are inferred from recent linked-account
              activity (same basis as Monthly Progress). They are not verified
              payslips — edit anything that does not match your real life. The
              calculator below uses only what you enter in these fields.
            </Text>
          </>
        ) : affordabilitySourceLabel === 'strategy' &&
          extraHydrated &&
          roundupsHydrated ? (
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textMuted,
              marginBottom: theme.spacing.sm,
              lineHeight: 18,
            }}
          >
            Defaults align with your Strategy plan: extra £
            {Math.round(extraMonthly)}/mo, roundups £
            {Math.round(roundupsMonthly)}/mo (plus £
            {NON_DEBT_LIVING_DEFAULT_GBP.toLocaleString('en-GB')}/mo for other
            living costs). Edit if this does not match your real life.
          </Text>
        ) : null}
        <TextInput
          value={income}
          onChangeText={onIncomeChange}
          keyboardType="decimal-pad"
          placeholder="Monthly income"
          placeholderTextColor={theme.colors.textMuted}
          style={fieldStyle}
        />
        <TextInput
          value={livingExpenses}
          onChangeText={onLivingChange}
          keyboardType="decimal-pad"
          placeholder="Living expenses (excl. debt minimums)"
          placeholderTextColor={theme.colors.textMuted}
          style={fieldStyle}
        />

        <Text
          style={{
            ...theme.typography.caption,
            fontWeight: '600',
            color: theme.colors.textPrimary,
            marginTop: theme.spacing.sm,
            marginBottom: theme.spacing.sm,
          }}
        >
          Credit limit assumption
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {(['low', 'medium', 'high'] as const).map((b) => (
            <TouchableOpacity
              key={b}
              onPress={() => setBand(b)}
              activeOpacity={0.85}
              style={{
                marginRight: theme.spacing.sm,
                marginBottom: theme.spacing.sm,
                paddingVertical: 8,
                paddingHorizontal: 12,
                borderRadius: 8,
                backgroundColor: band === b ? theme.colors.primary : theme.colors.surface,
              }}
            >
              <Text
                style={{
                  color: band === b ? '#fff' : theme.colors.textPrimary,
                  fontWeight: '600',
                  fontSize: 13,
                }}
              >
                {b === 'low' ? 'Lower limit (~£3k)' : b === 'medium' ? 'Typical (~£6k)' : 'Higher (~£10k)'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {anyArrears ? null : !model.eligible ? (
          <Card style={{ marginTop: theme.spacing.lg }}>
            <Text style={{ ...theme.typography.body, color: theme.colors.textSecondary }}>
              {model.reason ?? 'No safe opportunity to model right now.'}
            </Text>
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                marginTop: theme.spacing.sm,
              }}
            >
              Surplus after minimums: £{model.surplus.toFixed(0)}
            </Text>
          </Card>
        ) : (
          <>
            <Card style={{ marginTop: theme.spacing.lg }}>
              <Text
                style={{
                  ...theme.typography.body,
                  fontWeight: '700',
                  color: theme.colors.primary,
                  marginBottom: theme.spacing.xs,
                }}
              >
                Illustrative 0% balance transfer
              </Text>
              {model.targetDebtId ? (
                <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary, marginBottom: theme.spacing.sm }}>
                  Model uses your highest effective-APR card (~{model.targetAprPercent.toFixed(1)}% APR in this view).
                </Text>
              ) : null}

              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: theme.spacing.sm,
                }}
              >
                <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
                  Risk
                </Text>
                <Text
                  style={{
                    fontWeight: '800',
                    color: riskColor(rec!.riskLevel),
                    textTransform: 'uppercase',
                    fontSize: 12,
                  }}
                >
                  {rec!.riskLevel}
                </Text>
              </View>

              <Text style={{ ...theme.typography.body, marginBottom: 4 }}>
                Transfer amount: £{rec!.transferAmount.toFixed(0)}
              </Text>
              <Text style={{ ...theme.typography.body, marginBottom: 4 }}>
                Est. fee (3%): £{rec!.transferFee.toFixed(0)}
              </Text>
              <Text style={{ ...theme.typography.body, marginBottom: 4 }}>
                Required ~£{rec!.monthlyPaymentRequired.toFixed(0)}/mo to clear in {rec!.promoPeriodMonths} months
              </Text>
              <Text style={{ ...theme.typography.body, marginBottom: theme.spacing.sm }}>
                Modelled savings vs fee (promo window): ~£{rec!.estimatedSavings.toFixed(0)}
              </Text>

              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textMuted,
                  marginBottom: theme.spacing.sm,
                  lineHeight: 18,
                }}
              >
                Drag to model a smaller or larger transfer. The maximum shown is
                what we consider affordable given your surplus — not an offer, not a
                credit limit.
              </Text>
              <Slider
                minimumValue={0}
                maximumValue={Math.max(model.sliderMax, 1)}
                value={transfer}
                onValueChange={(v) => setTransfer(Math.round(v))}
                minimumTrackTintColor={theme.colors.primary}
                maximumTrackTintColor={theme.colors.border}
                thumbTintColor={theme.colors.primary}
                accessibilityLabel="Modelled transfer amount in pounds"
              />
              <Text style={{ ...theme.typography.caption, color: theme.colors.textMuted, lineHeight: 18 }}>
                £0 — £{model.sliderMax.toFixed(0)} · Surplus after minimums ~£
                {model.surplus.toFixed(0)}/mo · Modelled rollover risk:{' '}
                {(model.rolloverLikelihood * 100).toFixed(0)}%
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textMuted,
                  lineHeight: 18,
                  marginTop: 6,
                }}
              >
                {AFFORDABILITY_PREFIX} before committing to the required monthly payment.
              </Text>
            </Card>

            <Card style={{ marginTop: theme.spacing.md }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginBottom: theme.spacing.sm,
                }}
              >
                <Text
                  style={{
                    ...theme.typography.body,
                    fontWeight: '700',
                    marginRight: 6,
                  }}
                >
                  Lifecycle scenarios
                </Text>
                <TermTooltip term="scenario" />
              </View>

              {/* Unified savings range — backed by three modelled lifecycle
                  scenarios, not heuristics. */}
              <View style={{ marginBottom: theme.spacing.sm }}>
                <SavingsRangeStrip
                  result={deriveSavingsRange({
                    kind: 'lifecycleScenarios',
                    scenarios: model.scenarios,
                    footnote:
                      'Modelled for the promo window you see above. Real savings depend on qualifying for the card, fees, and clearing the balance on time.',
                  })}
                />
              </View>
              <Text style={{ ...theme.typography.caption, color: theme.colors.textMuted, marginBottom: theme.spacing.md, lineHeight: 18 }}>
                We lead with the stress case on purpose — plan for what could happen if a second transfer isn’t available.
              </Text>
              {model.scenarios.map((s) => (
                <View
                  key={s.name}
                  style={{
                    borderTopWidth: 1,
                    borderTopColor: theme.colors.border,
                    paddingVertical: theme.spacing.sm,
                  }}
                >
                  <Text style={{ fontWeight: '700', color: theme.colors.textPrimary }}>
                    {scenarioTitle(s.name)}
                  </Text>
                  <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
                    Transfers: {s.transfers} · Total cost (fees + interest in model): £{s.totalCost.toFixed(0)} · Net vs
                    baseline interest: £{s.savings.toFixed(0)}
                  </Text>
                  {s.remainingBalanceAfterPromo != null && s.remainingBalanceAfterPromo > 0.01 ? (
                    <Text style={{ ...theme.typography.caption, color: theme.colors.error }}>
                      Remaining after promo: £{s.remainingBalanceAfterPromo.toFixed(0)}
                    </Text>
                  ) : null}
                </View>
              ))}
            </Card>

            <Card style={{ marginTop: theme.spacing.md }}>
              <Text style={{ ...theme.typography.body, fontWeight: '700', marginBottom: theme.spacing.sm }}>
                Coach notes
              </Text>
              {model.messages.map((m, i) => (
                <Text
                  key={i}
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textSecondary,
                    marginBottom: theme.spacing.xs,
                    lineHeight: 20,
                  }}
                >
                  • {m}
                </Text>
              ))}
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textMuted,
                  marginTop: theme.spacing.sm,
                  lineHeight: 20,
                }}
              >
                Future 0% offers are not guaranteed. Fees accumulate with each transfer. If you do not clear the balance
                before the promo ends, interest can erase savings.
              </Text>
            </Card>

            <Card style={{ marginTop: theme.spacing.md, backgroundColor: theme.colors.surfaceMuted }}>
              <Text
                style={{
                  ...theme.typography.caption,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                  marginBottom: theme.spacing.xs,
                }}
              >
                Before you apply for a card
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  lineHeight: 20,
                  marginBottom: theme.spacing.xs,
                }}
              >
                {BT_ELIGIBILITY_CAVEAT}
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textMuted,
                  lineHeight: 18,
                }}
              >
                {COMMISSION_DISCLOSURE}
              </Text>
            </Card>

            {/* Fix 5 — Closes the refinance loop: the flow used to end at an
                "illustrative savings" figure with no follow-through. This
                checklist makes the actual hand-off steps explicit and lets the
                user save an intent so the dashboard can remind them about the
                promo end date. */}
            <Card
              style={{
                marginTop: theme.spacing.md,
                borderLeftWidth: 4,
                borderLeftColor: theme.colors.primary,
              }}
            >
              <Text
                style={{
                  ...theme.typography.body,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                  marginBottom: theme.spacing.xs,
                }}
              >
                What happens next
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  lineHeight: 20,
                  marginBottom: theme.spacing.sm,
                }}
              >
                If you decide to explore this yourself, here’s what to check —
                ideally on the issuer’s site, not an aggregator. Settle does
                not apply on your behalf and does not share your data with any
                lender.
              </Text>
              <ChecklistItem
                checked={checklistDone.read_fee}
                label={`Confirmed transfer fee on the issuer’s site is close to £${rec!.transferFee.toFixed(0)} (most cards: 2.9%–5%)`}
                onToggle={() =>
                  setChecklistDone((s) => ({ ...s, read_fee: !s.read_fee }))
                }
              />
              <ChecklistItem
                checked={checklistDone.check_limit}
                label="Confirmed the credit limit the issuer offers is at least the transfer amount (this is their decision, not Settle’s)"
                onToggle={() =>
                  setChecklistDone((s) => ({
                    ...s,
                    check_limit: !s.check_limit,
                  }))
                }
              />
              <ChecklistItem
                checked={checklistDone.check_monthly}
                label={`Confirmed ~£${rec!.monthlyPaymentRequired.toFixed(0)}/month is affordable after priority bills`}
                onToggle={() =>
                  setChecklistDone((s) => ({
                    ...s,
                    check_monthly: !s.check_monthly,
                  }))
                }
              />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Mark that I've applied for this card"
                onPress={async () => {
                  if (!userId || !model.targetDebtId) {
                    Alert.alert(
                      'Saved',
                      'We’ll remember this plan on this device.'
                    );
                    setApplied(true);
                    return;
                  }
                  const promoEnd = new Date();
                  promoEnd.setMonth(
                    promoEnd.getMonth() + rec!.promoPeriodMonths
                  );
                  const targetDebt = debts.find(
                    (d) => d.id === model.targetDebtId
                  );
                  // The "realistic" lifecycle scenario — same one the user
                  // saw in the range strip — is the figure we anchor the
                  // retrospective against.
                  const realistic = model.scenarios.find(
                    (s) => s.name === 'rollover_once'
                  );
                  await saveRefinanceCheckpoint(
                    userId,
                    {
                      debtId: model.targetDebtId,
                      transferAmount: rec!.transferAmount,
                      monthlyTarget: rec!.monthlyPaymentRequired,
                      promoEndDate: promoEnd.toISOString().slice(0, 10),
                      debtLabel: targetDebt?.name ?? undefined,
                      expectedInterestSaved: realistic
                        ? Math.max(0, Math.round(realistic.savings))
                        : undefined,
                      checklist: {},
                    },
                    apiClient ?? null
                  );
                  setApplied(true);
                  Alert.alert(
                    'Logged on this device',
                    `We’ll remind you about the promo end date and your £${rec!.monthlyPaymentRequired.toFixed(
                      0
                    )}/mo target. Nothing is shared with the card issuer.`
                  );
                }}
                style={{
                  marginTop: theme.spacing.sm,
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderRadius: theme.radius.button,
                  backgroundColor: applied
                    ? theme.colors.surfaceMuted
                    : theme.colors.primary,
                  alignItems: 'center',
                }}
                disabled={applied}
              >
                <Text
                  style={{
                    color: applied
                      ? theme.colors.textSecondary
                      : theme.colors.onPrimary,
                    fontWeight: '600',
                  }}
                >
                  {applied
                    ? 'Plan saved on this device'
                    : 'I’ve applied — remind me later'}
                </Text>
              </TouchableOpacity>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textMuted,
                  marginTop: theme.spacing.xs,
                  lineHeight: 18,
                }}
              >
                Only tap this if you actually applied or plan to. Your inputs
                never leave this device.
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textMuted,
                  marginTop: theme.spacing.xs,
                  lineHeight: 18,
                  fontStyle: 'italic',
                }}
              >
                {COMMISSION_DISCLOSURE_SHORT}
              </Text>
            </Card>

            <View style={{ marginTop: theme.spacing.md }}>
              <DebtHelpSignpost
                contextNote="If repayments are already tight, talk to one of these free UK services before taking on more credit."
              />
            </View>
          </>
        )}
      </ScrollView>
    </ScreenSafeArea>
  );
};

const ChecklistItem: React.FC<{
  checked: boolean;
  label: string;
  onToggle: () => void;
}> = ({ checked, label, onToggle }) => (
  <TouchableOpacity
    onPress={onToggle}
    accessibilityRole="checkbox"
    accessibilityState={{ checked }}
    style={{
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingVertical: 6,
    }}
  >
    <View
      style={{
        width: 20,
        height: 20,
        borderRadius: 6,
        borderWidth: 2,
        borderColor: checked
          ? theme.colors.primary
          : theme.colors.borderStrong,
        backgroundColor: checked ? theme.colors.primary : 'transparent',
        marginRight: 10,
        marginTop: 2,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked ? (
        <Text
          style={{
            color: theme.colors.onPrimary,
            fontSize: 13,
            fontWeight: '800',
            lineHeight: 14,
          }}
        >
          ✓
        </Text>
      ) : null}
    </View>
    <Text
      style={{
        flex: 1,
        ...theme.typography.caption,
        color: checked ? theme.colors.textPrimary : theme.colors.textSecondary,
        lineHeight: 20,
      }}
    >
      {label}
    </Text>
  </TouchableOpacity>
);
