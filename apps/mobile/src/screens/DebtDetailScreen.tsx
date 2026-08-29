import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  amortizingMonthlyPayment,
  analyzeCreditCardPromoVsPayoff,
  buildLoanAmortizationSchedule,
  monthsToRepayAtFixedMonthlyPayment,
  type CandidateDebt,
  type CreditCardBalanceKind,
  type CreditCardPathSimInput,
  type CreditCardPromoPayoffAnalysis,
  type MobileApiClient,
  type OverpaymentEffect,
  type PortfolioDashboardStats,
} from '@debtwise/core';
import { sanitiseMoneyInput } from '../debt/detectedDebt';
import { theme } from '../ui/theme';
import { Card } from '../ui/Card';
import { ScreenSafeArea } from '../ui/ScreenSafeArea';
import { PrimaryButton } from '../ui/PrimaryButton';
import { CreditCardPathComparisonChart } from '../components/CreditCardPathComparisonChart';
import { CreditCardBalanceKindPrompt } from '../components/CreditCardBalanceKindPrompt';
import { BalanceKindSelectionFeedback } from '../components/BalanceKindSelectionFeedback';
import { LoanRepaymentScheduleSection } from '../components/LoanRepaymentScheduleSection';
import { AT_A_GLANCE_INTRO } from '../copy/ukConsumerCreditLoanExplainer';
import { DebtHelpSignpost } from '../components/DebtHelpSignpost';
import { TermTooltip } from '../ui/TermTooltip';

type Props = {
  debtId: string;
  debts: CandidateDebt[];
  userId: string;
  apiClient: MobileApiClient;
  onClose: () => void;
  onSaved: (
    debts: CandidateDebt[],
    dashboard: PortfolioDashboardStats
  ) => void | Promise<void>;
};

const fieldStyle = {
  ...theme.field,
  fontSize: theme.typography.body.fontSize,
  color: theme.colors.textPrimary,
  marginBottom: theme.spacing.sm,
} as const;

const TYPES = ['credit_card', 'loan', 'bnpl'] as const;

const OVERPAY_EFFECTS: { value: OverpaymentEffect; label: string }[] = [
  { value: 'reduce_term', label: 'Reduce loan term (finish sooner)' },
  { value: 'reduce_payment', label: 'Reduce monthly payment' },
  { value: 'mixed', label: 'Combination of both' },
];

function overpayEffectLabel(e: OverpaymentEffect | undefined | null): string {
  const row = OVERPAY_EFFECTS.find((x) => x.value === e);
  return row?.label ?? '—';
}

function typeLabel(t: (typeof TYPES)[number]): string {
  if (t === 'credit_card') return 'Credit card';
  if (t === 'bnpl') return 'Buy now, pay later';
  return 'Loan';
}

function ccBalanceKindLabel(k: CreditCardBalanceKind | undefined): string {
  if (!k || k === 'unknown') return 'Not set — we use an estimate';
  if (k === 'balance_transfer') return 'Balance transfer';
  if (k === 'spending') return 'Spending';
  return 'Cash transfer';
}

function creditCardOutlookExplanation(a: CreditCardPromoPayoffAnalysis): string {
  switch (a.kind) {
    case 'not_credit_card':
      return '';
    case 'no_promo':
      return 'No interest-free period is saved. Simulations use your headline APR every month.';
    case 'promo_elapsed':
      return `Your saved 0% end date is in the past — we treat ${a.standardAprLabel} as the rate after the promo in the model.`;
    case 'promo_active':
      if (a.willStillOweWhenPromoEnds) {
        return `At your minimum payment while interest stays at 0%, this balance is unlikely to clear before ${a.promoEndsLabel}. Repayment plans assume you transfer the balance using the settings below (fee plus a new 0% window), instead of paying revert interest first.`;
      }
      if (a.monthsToClearAtMinimum != null) {
        return `At your minimum payment with no interest during the promo, you could clear this card in about ${a.monthsToClearAtMinimum} month(s), before ${a.promoEndsLabel}. Standard APR would only apply after that date if a balance remained.`;
      }
      return `Add a positive minimum payment to estimate payoff versus your 0% end date (${a.promoEndsLabel}). After that date, standard APR applies to any remaining balance in the model.`;
    default:
      return '';
  }
}

/**
 * Modelled interest left and projected payoff length from the same amortization
 * schedule as the chart. When minimum payment is positive, payoff length follows
 * paying that amount until cleared — remaining term is not the number of payments
 * in that case (it is used for the level instalment when minimum is zero).
 */
function computeLoanModelSummary(
  balance: number,
  annualAprPercent: number,
  minimumPayment: number,
  termMonths: number
): {
  currentBalance: number;
  enteredTermMonths: number;
  interestRemaining: number;
  projectedPaymentsAtMinimum: number;
} | null {
  const sch = buildLoanAmortizationSchedule(
    balance,
    annualAprPercent,
    termMonths,
    minimumPayment
  );
  if (!sch?.length) return null;
  const interestRemaining = sch.reduce((s, r) => s + r.interest, 0);
  const projectedPaymentsAtMinimum = sch.length;
  return {
    currentBalance: balance,
    enteredTermMonths: termMonths,
    interestRemaining,
    projectedPaymentsAtMinimum,
  };
}

function ReadOnlyRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ marginBottom: theme.spacing.md }}>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textSecondary,
          marginBottom: 4,
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          fontSize: 16,
          fontWeight: '600',
          color: theme.colors.textPrimary,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

type AtAGlanceModel = {
  currentBalance: number;
  enteredTermMonths: number;
  interestRemaining: number;
  projectedPaymentsAtMinimum: number;
};

function AtGlanceFigureCell({
  label,
  value,
  marginRight,
}: {
  label: string;
  value: string;
  marginRight?: number;
}) {
  return (
    <View
      style={{
        flex: 1,
        marginRight,
        padding: theme.spacing.md,
        borderRadius: theme.radius.card,
        backgroundColor: theme.colors.surfaceMuted,
        borderWidth: 1,
        borderColor: theme.colors.border,
      }}
    >
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textSecondary,
          marginBottom: 6,
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          fontSize: 17,
          fontWeight: '700',
          color: theme.colors.textPrimary,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

function AtAGlanceLoanCard({
  model,
  emptyMessage,
}: {
  model: AtAGlanceModel | null;
  emptyMessage: string;
}) {
  return (
    <Card style={{ marginBottom: theme.spacing.md }}>
      <Text
        style={{
          ...theme.typography.headingMedium,
          color: theme.colors.textPrimary,
          marginBottom: theme.spacing.md,
        }}
      >
        At a glance
      </Text>
      {model ? (
        <>
          <View
            style={{
              flexDirection: 'row',
              marginBottom: theme.spacing.sm,
            }}
          >
            <AtGlanceFigureCell
              label="Current balance"
              value={`£${model.currentBalance.toFixed(2)}`}
              marginRight={theme.spacing.sm}
            />
            <AtGlanceFigureCell
              label="Remaining term (your details)"
              value={`${model.enteredTermMonths} months`}
            />
          </View>
          <View style={{ flexDirection: 'row' }}>
            <AtGlanceFigureCell
              label="Total interest (this model)"
              value={`£${model.interestRemaining.toFixed(2)}`}
              marginRight={theme.spacing.sm}
            />
            <AtGlanceFigureCell
              label="Projected payments (at minimum)"
              value={`${model.projectedPaymentsAtMinimum}`}
            />
          </View>
        </>
      ) : (
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            lineHeight: 20,
          }}
        >
          {emptyMessage}
        </Text>
      )}
    </Card>
  );
}

function AtAGlancePageFootnote() {
  return (
    <Text
      style={{
        ...theme.typography.caption,
        color: theme.colors.textMuted,
        lineHeight: 20,
        marginBottom: theme.spacing.lg,
      }}
    >
      {AT_A_GLANCE_INTRO}
    </Text>
  );
}

export const DebtDetailScreen: React.FC<Props> = ({
  debtId,
  debts,
  userId,
  apiClient,
  onClose,
  onSaved,
}) => {
  const debt = useMemo(
    () => debts.find((d) => d.id === debtId),
    [debts, debtId]
  );

  const [name, setName] = useState('');
  const [balanceStr, setBalanceStr] = useState('');
  const [aprStr, setAprStr] = useState('');
  const [minStr, setMinStr] = useState('');
  const [debtType, setDebtType] = useState<CandidateDebt['type']>('loan');
  const [zeroPct, setZeroPct] = useState(false);
  const [interestFreeUntil, setInterestFreeUntil] = useState('');
  const [standardAprStr, setStandardAprStr] = useState('');
  const [termMonthsStr, setTermMonthsStr] = useState('');
  const [overpayAllow, setOverpayAllow] = useState(true);
  const [overpayEffect, setOverpayEffect] =
    useState<OverpaymentEffect>('reduce_term');
  const [overpayFeeStr, setOverpayFeeStr] = useState('');
  const [earlyChargeStr, setEarlyChargeStr] = useState('');
  const [btFeeStr, setBtFeeStr] = useState('4.99');
  const [btMinPctStr, setBtMinPctStr] = useState('1');
  const [btPromoMonthsStr, setBtPromoMonthsStr] = useState('18');
  const [ccBalanceKind, setCcBalanceKind] =
    useState<CreditCardBalanceKind>('unknown');
  /** Fix 1 — arrears awareness: surfaced as a read-only badge and an editable
   *  switch, plumbed through save to the API. Stays false when undefined on
   *  the source debt so existing portfolios aren't retroactively flagged. */
  const [isInArrears, setIsInArrears] = useState(false);
  const [balanceKindFeedback, setBalanceKindFeedback] = useState<{
    kind: CreditCardBalanceKind;
    token: number;
  } | null>(null);
  const [ccChartPulseKey, setCcChartPulseKey] = useState(0);
  const [saving, setSaving] = useState(false);

  const bumpBalanceKindFeedback = useCallback((kind: CreditCardBalanceKind) => {
    setBalanceKindFeedback({ kind, token: Date.now() });
    setCcChartPulseKey((k) => k + 1);
  }, []);
  /** When false, loan/plan details and overpayment fields are read-only until user taps Edit. */
  const [editingDetails, setEditingDetails] = useState(false);

  /** Type, balances, term, and card interest/BT model — everything except overpayment / early charge fields. */
  const hydrateCoreFromDebt = useCallback((d: CandidateDebt) => {
    setName(d.name);
    setBalanceStr(String(d.balance));
    setAprStr(String(d.apr));
    setMinStr(String(d.minimumPayment));
    setDebtType(d.type);
    const hasFree = Boolean(d.interestFreeUntil?.trim());
    setZeroPct(hasFree);
    setInterestFreeUntil(
      d.interestFreeUntil ? d.interestFreeUntil.slice(0, 10) : ''
    );
    setStandardAprStr(
      d.standardApr != null && Number.isFinite(d.standardApr)
        ? String(d.standardApr)
        : String(d.apr)
    );
    setTermMonthsStr(
      d.remainingTermMonths != null ? String(d.remainingTermMonths) : ''
    );
    setBtFeeStr(
      d.balanceTransferFeePercent != null && Number.isFinite(d.balanceTransferFeePercent)
        ? String(d.balanceTransferFeePercent)
        : '4.99'
    );
    setBtMinPctStr(
      d.minimumPaymentPercent != null && Number.isFinite(d.minimumPaymentPercent)
        ? String(d.minimumPaymentPercent)
        : '1'
    );
    setBtPromoMonthsStr(
      d.balanceTransferPromoMonths != null && Number.isFinite(d.balanceTransferPromoMonths)
        ? String(d.balanceTransferPromoMonths)
        : '18'
    );
    setCcBalanceKind(d.creditCardBalanceKind ?? 'unknown');
    setIsInArrears(d.isInArrears === true);
  }, []);

  const hydrate = useCallback((d: CandidateDebt) => {
    hydrateCoreFromDebt(d);
    setOverpayAllow(d.overpaymentAllowed !== false);
    setOverpayEffect(d.overpaymentEffect ?? 'reduce_term');
    setOverpayFeeStr(
      d.overpaymentFeePercent != null ? String(d.overpaymentFeePercent) : ''
    );
    setEarlyChargeStr(
      d.earlyRepaymentCharge != null ? String(d.earlyRepaymentCharge) : ''
    );
  }, [hydrateCoreFromDebt]);

  useEffect(() => {
    if (debt) hydrate(debt);
  }, [debt, hydrate]);

  const cancelEditingDetails = useCallback(() => {
    if (debt) hydrate(debt);
    setEditingDetails(false);
  }, [debt, hydrate]);

  /**
   * Months to clear at the current minimum (same as monthsToRepayAtFixedMonthlyPayment),
   * or a saved remainingTermMonths when set. Used for At a glance and read-only copy;
   * does not change strategy base payment (minimum still governs).
   */
  const loanPayoffMonthsReadOnly = useMemo(() => {
    if (!debt || (debt.type !== 'loan' && debt.type !== 'bnpl')) return null;
    const inferred = monthsToRepayAtFixedMonthlyPayment(
      debt.balance,
      debt.apr,
      debt.minimumPayment
    );
    const months = debt.remainingTermMonths ?? inferred;
    if (months == null || months <= 0) return null;
    return { months };
  }, [debt]);

  const loanGlanceReadOnly = useMemo(() => {
    if (!debt || (debt.type !== 'loan' && debt.type !== 'bnpl')) return null;
    const term = loanPayoffMonthsReadOnly?.months ?? 0;
    if (term <= 0 || debt.balance <= 0) return null;
    return computeLoanModelSummary(
      debt.balance,
      debt.apr,
      debt.minimumPayment,
      term
    );
  }, [debt, loanPayoffMonthsReadOnly]);

  const loanGlanceDraft = useMemo(() => {
    if (debtType !== 'loan' && debtType !== 'bnpl') return null;
    const balance = Math.max(0, parseFloat(balanceStr) || 0);
    const apr = Math.min(100, Math.max(0, parseFloat(aprStr) || 0));
    const minPay = Math.max(0, parseFloat(minStr) || 0);
    const term = termMonthsStr.trim()
      ? Math.floor(parseFloat(termMonthsStr) || 0)
      : 0;
    if (balance <= 0 || term <= 0) return null;
    return computeLoanModelSummary(balance, apr, minPay, term);
  }, [debtType, balanceStr, aprStr, minStr, termMonthsStr]);

  const ccPromoReadOnlyAnalysis = useMemo((): CreditCardPromoPayoffAnalysis | null => {
    if (!debt || debt.type !== 'credit_card') return null;
    return analyzeCreditCardPromoVsPayoff({
      type: 'credit_card',
      balance: debt.balance,
      minimumPayment: debt.minimumPayment,
      interestFreeUntil: debt.interestFreeUntil,
      apr: debt.apr,
      standardApr: debt.standardApr ?? debt.apr,
    });
  }, [debt]);

  const ccPromoDraftAnalysis = useMemo((): CreditCardPromoPayoffAnalysis | null => {
    if (debtType !== 'credit_card') return null;
    const balance = Math.max(0, parseFloat(balanceStr) || 0);
    const minimumPayment = Math.max(0, parseFloat(minStr) || 0);
    const apr = Math.min(100, Math.max(0, parseFloat(aprStr) || 0));
    const sa = parseFloat(standardAprStr);
    const standardApr =
      Number.isFinite(sa) && sa >= 0 ? Math.min(100, sa) : apr;
    let interestFreeIso: string | undefined;
    if (zeroPct && interestFreeUntil.trim()) {
      const d = new Date(`${interestFreeUntil.trim()}T12:00:00`);
      if (!Number.isNaN(d.getTime())) interestFreeIso = d.toISOString();
    }
    return analyzeCreditCardPromoVsPayoff({
      type: 'credit_card',
      balance,
      minimumPayment,
      interestFreeUntil: interestFreeIso,
      apr,
      standardApr,
    });
  }, [
    debtType,
    balanceStr,
    minStr,
    aprStr,
    standardAprStr,
    zeroPct,
    interestFreeUntil,
  ]);

  const ccSimReadOnly = useMemo((): CreditCardPathSimInput | null => {
    if (!debt || debt.type !== 'credit_card') return null;
    return {
      balance: debt.balance,
      minimumPayment: debt.minimumPayment,
      apr: debt.apr,
      standardApr: debt.standardApr ?? debt.apr,
      promotionalApr: debt.promotionalApr,
      interestFreeUntil: debt.interestFreeUntil,
      balanceTransferFeePercent: debt.balanceTransferFeePercent,
      minimumPaymentPercent: debt.minimumPaymentPercent,
      balanceTransferPromoMonths: debt.balanceTransferPromoMonths,
      balanceTransferDurationMonths: debt.balanceTransferDurationMonths,
      creditCardBalanceKind: debt.creditCardBalanceKind,
    };
  }, [debt]);

  const ccSimDraft = useMemo((): CreditCardPathSimInput | null => {
    if (debtType !== 'credit_card') return null;
    const balance = Math.max(0, parseFloat(balanceStr) || 0);
    const minimumPayment = Math.max(0, parseFloat(minStr) || 0);
    const apr = Math.min(100, Math.max(0, parseFloat(aprStr) || 0));
    const sa = parseFloat(standardAprStr);
    const standardApr =
      Number.isFinite(sa) && sa >= 0 ? Math.min(100, sa) : apr;
    let interestFreeIso: string | undefined;
    if (zeroPct && interestFreeUntil.trim()) {
      const d = new Date(`${interestFreeUntil.trim()}T12:00:00`);
      if (!Number.isNaN(d.getTime())) interestFreeIso = d.toISOString();
    }
    const bf = parseFloat(btFeeStr);
    const mp = parseFloat(btMinPctStr);
    const pm = parseInt(btPromoMonthsStr.replace(/[^0-9]/g, ''), 10);
    return {
      balance,
      minimumPayment,
      apr,
      standardApr,
      promotionalApr: zeroPct ? 0 : undefined,
      interestFreeUntil: interestFreeIso,
      balanceTransferFeePercent:
        Number.isFinite(bf) && bf >= 0 && bf <= 100 ? bf : undefined,
      minimumPaymentPercent:
        Number.isFinite(mp) && mp >= 0 && mp <= 100 ? mp : undefined,
      balanceTransferPromoMonths:
        Number.isFinite(pm) && pm >= 1 && pm <= 120 ? pm : undefined,
      creditCardBalanceKind: ccBalanceKind,
    };
  }, [
    debtType,
    balanceStr,
    minStr,
    aprStr,
    standardAprStr,
    zeroPct,
    interestFreeUntil,
    btFeeStr,
    btMinPctStr,
    btPromoMonthsStr,
    ccBalanceKind,
  ]);

  const suggestTermFromMinimumPayment = useCallback(() => {
    const balance = Math.max(0, parseFloat(balanceStr) || 0);
    const apr = Math.min(100, Math.max(0, parseFloat(aprStr) || 0));
    const minPay = Math.max(0, parseFloat(minStr) || 0);
    if (balance <= 0) {
      Alert.alert('Balance needed', 'Enter a positive balance first.');
      return;
    }
    if (minPay <= 0) {
      Alert.alert('Minimum needed', 'Enter your minimum monthly payment first.');
      return;
    }
    const m = monthsToRepayAtFixedMonthlyPayment(balance, apr, minPay);
    if (m == null) {
      Alert.alert(
        'Cannot estimate',
        "Minimum must cover the first month's interest. Try a higher payment or check APR."
      );
      return;
    }
    setTermMonthsStr(String(m));
  }, [balanceStr, aprStr, minStr]);

  const suggestMinimumForTerm = useCallback(() => {
    const balance = Math.max(0, parseFloat(balanceStr) || 0);
    const apr = Math.min(100, Math.max(0, parseFloat(aprStr) || 0));
    const term = termMonthsStr.trim()
      ? Math.floor(parseFloat(termMonthsStr) || 0)
      : 0;
    if (balance <= 0) {
      Alert.alert('Balance needed', 'Enter a positive balance first.');
      return;
    }
    if (term <= 0) {
      Alert.alert('Term needed', 'Enter remaining term in months first.');
      return;
    }
    const level = amortizingMonthlyPayment(balance, apr, term);
    if (level <= 0 || !Number.isFinite(level)) {
      Alert.alert('Cannot estimate', 'Check balance, APR, and term.');
      return;
    }
    setMinStr(level.toFixed(2));
  }, [balanceStr, aprStr, termMonthsStr]);

  const handleSave = async () => {
    const balance = Math.max(0, parseFloat(balanceStr) || 0);
    const apr = Math.min(100, Math.max(0, parseFloat(aprStr) || 0));
    const minimumPayment = Math.max(0, parseFloat(minStr) || 0);
    const trimmedName = name.trim();
    if (!trimmedName) {
      Alert.alert('Provider needed', 'Please enter a provider for this debt.');
      return;
    }

    let remainingTermMonths: number | null | undefined;
    if (termMonthsStr.trim()) {
      const t = Math.floor(parseFloat(termMonthsStr) || 0);
      remainingTermMonths = t >= 0 ? t : null;
    } else {
      remainingTermMonths = null;
    }

    let interestFreeUntilIso: string | null = null;
    let promotionalApr: number | null = null;
    let standardApr: number | null = null;

    if (debtType === 'credit_card' && zeroPct) {
      if (!interestFreeUntil.trim()) {
        Alert.alert(
          'Date needed',
          'Add when the 0% period ends, or turn off the 0% toggle.'
        );
        return;
      }
      const parsed = new Date(`${interestFreeUntil.trim()}T12:00:00`);
      if (Number.isNaN(parsed.getTime())) {
        Alert.alert('Invalid date', 'Use the YYYY-MM-DD format.');
        return;
      }
      interestFreeUntilIso = parsed.toISOString();
      promotionalApr = 0;
      const sa = parseFloat(standardAprStr);
      standardApr =
        Number.isFinite(sa) && sa >= 0 ? Math.min(100, sa) : apr;
    } else if (debtType === 'credit_card') {
      interestFreeUntilIso = null;
      promotionalApr = null;
      standardApr = null;
    } else {
      interestFreeUntilIso = null;
      promotionalApr = null;
      standardApr = null;
    }

    const overpaymentFeePercent = overpayAllow
      ? overpayFeeStr.trim()
        ? Math.min(100, Math.max(0, parseFloat(overpayFeeStr) || 0))
        : null
      : null;

    const earlyRepaymentCharge = earlyChargeStr.trim()
      ? Math.max(0, parseFloat(earlyChargeStr) || 0)
      : null;

    const overpaymentEffectPatch =
      (debtType === 'loan' || debtType === 'bnpl') && overpayAllow
        ? overpayEffect
        : null;

    const btPatch =
      debtType === 'credit_card'
        ? (() => {
            const bf = parseFloat(btFeeStr);
            const mp = parseFloat(btMinPctStr);
            const pm = parseInt(btPromoMonthsStr.replace(/[^0-9]/g, ''), 10);
            return {
              balanceTransferFeePercent:
                Number.isFinite(bf) && bf >= 0 && bf <= 100 ? bf : 4.99,
              minimumPaymentPercent:
                Number.isFinite(mp) && mp >= 0 && mp <= 100 ? mp : 1,
              balanceTransferPromoMonths:
                Number.isFinite(pm) && pm >= 1 && pm <= 120 ? pm : 18,
            };
          })()
        : {
            balanceTransferFeePercent: null as number | null,
            minimumPaymentPercent: null as number | null,
            balanceTransferPromoMonths: null as number | null,
          };

    setSaving(true);
    try {
      const res = await apiClient.updatePortfolioDebt(userId, {
        debtId,
        name: trimmedName,
        balance,
        apr,
        minimumPayment,
        type: debtType,
        remainingTermMonths,
        interestFreeUntil: interestFreeUntilIso,
        promotionalApr,
        standardApr,
        overpaymentAllowed: overpayAllow,
        overpaymentEffect: overpaymentEffectPatch,
        overpaymentFeePercent,
        earlyRepaymentCharge,
        creditCardBalanceKind:
          debtType === 'credit_card' ? ccBalanceKind : null,
        isInArrears,
        ...btPatch,
      });
      await onSaved(res.debts, res.dashboard);
      setEditingDetails(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      Alert.alert('Could not save', msg);
    } finally {
      setSaving(false);
    }
  };

  if (!debt) {
    return (
      <ScreenSafeArea style={{ padding: theme.spacing.lg }}>
        <Text style={{ ...theme.typography.body, marginBottom: theme.spacing.md }}>
          This debt is no longer in your portfolio.
        </Text>
        <PrimaryButton title="Back" onPress={onClose} />
      </ScreenSafeArea>
    );
  }

  const coreDebtFields = (
    <>
      <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
        Provider
      </Text>
      <TextInput
        value={name}
        onChangeText={setName}
        style={fieldStyle}
        placeholder="e.g. bank or lender name"
        placeholderTextColor={theme.colors.textMuted}
      />
      <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
        Balance (£)
      </Text>
      <TextInput
        value={balanceStr}
        onChangeText={(t) => setBalanceStr(sanitiseMoneyInput(t))}
        keyboardType="decimal-pad"
        style={fieldStyle}
      />
      <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
        APR (%)
      </Text>
      <TextInput
        value={aprStr}
        onChangeText={(t) => setAprStr(sanitiseMoneyInput(t))}
        keyboardType="decimal-pad"
        style={fieldStyle}
      />
      <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
        Minimum payment (£)
      </Text>
      <TextInput
        value={minStr}
        onChangeText={(t) => setMinStr(sanitiseMoneyInput(t))}
        keyboardType="decimal-pad"
        style={fieldStyle}
      />
      {(debtType === 'loan' || debtType === 'bnpl') && (
        <TouchableOpacity
          onPress={suggestTermFromMinimumPayment}
          style={{ marginBottom: theme.spacing.sm }}
        >
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.primary,
              fontWeight: '600',
            }}
          >
            Estimate remaining months from balance, APR & minimum
          </Text>
        </TouchableOpacity>
      )}
    </>
  );

  return (
    <ScreenSafeArea style={{ flex: 1 }}>
      <ScrollView
        nestedScrollEnabled
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.xl,
          paddingTop: theme.spacing.sm,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {!editingDetails ? (
          <>
            {(debt.type === 'loan' || debt.type === 'bnpl') && (
              <AtAGlanceLoanCard
                model={loanGlanceReadOnly}
                emptyMessage="Add remaining term (months) in edit mode to see this summary."
              />
            )}

            {(debt.type === 'loan' || debt.type === 'bnpl') && (
              <LoanRepaymentScheduleSection
                balanceStr={String(debt.balance)}
                aprStr={String(debt.apr)}
                minStr={String(debt.minimumPayment)}
                termMonthsStr={
                  debt.remainingTermMonths != null
                    ? String(debt.remainingTermMonths)
                    : ''
                }
                variant={debt.type === 'bnpl' ? 'bnpl' : 'loan'}
              />
            )}

            <Card style={{ marginBottom: theme.spacing.md }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: theme.spacing.sm,
                }}
              >
                <Text
                  style={{
                    ...theme.typography.headingMedium,
                    color: theme.colors.textPrimary,
                    flex: 1,
                    marginRight: theme.spacing.sm,
                  }}
                >
                  Debt & overpayment
                </Text>
                <TouchableOpacity
                  onPress={() => setEditingDetails(true)}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityRole="button"
                  accessibilityLabel="Edit debt and overpayment"
                >
                  <Ionicons
                    name="create-outline"
                    size={24}
                    color={theme.colors.primary}
                  />
                </TouchableOpacity>
              </View>
              {debt.isInArrears ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    alignSelf: 'flex-start',
                    backgroundColor: theme.colors.surfaceMuted,
                    borderLeftWidth: 3,
                    borderLeftColor: theme.colors.primary,
                    paddingVertical: 6,
                    paddingHorizontal: theme.spacing.sm,
                    borderRadius: 6,
                    marginBottom: theme.spacing.sm,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '700',
                      color: theme.colors.textPrimary,
                      marginRight: 6,
                    }}
                  >
                    You’ve flagged this as in arrears
                  </Text>
                  <TermTooltip term="arrears" />
                </View>
              ) : null}
              <ReadOnlyRow label="Debt type" value={typeLabel(debt.type)} />
              <ReadOnlyRow label="Provider" value={debt.name || '—'} />
              {debt.type === 'credit_card' ? (
                <ReadOnlyRow
                  label="Balance"
                  value={`£${debt.balance.toFixed(2)}`}
                />
              ) : null}
              {debt.type === 'credit_card' &&
              debt.creditCardBalanceKind &&
              debt.creditCardBalanceKind !== 'unknown' ? (
                <ReadOnlyRow
                  label="Balance mostly from"
                  value={ccBalanceKindLabel(debt.creditCardBalanceKind)}
                />
              ) : null}
              {debt.type === 'credit_card' ? (
                <CreditCardBalanceKindPrompt
                  debtId={debt.id}
                  userId={userId}
                  apiClient={apiClient}
                  onUpdated={onSaved}
                  onKindSaved={bumpBalanceKindFeedback}
                  currentKind={debt.creditCardBalanceKind}
                />
              ) : null}
              {debt.type === 'credit_card' ? (
                <BalanceKindSelectionFeedback
                  kind={balanceKindFeedback?.kind ?? null}
                  replayKey={balanceKindFeedback?.token ?? 0}
                  onFadeOutComplete={() => setBalanceKindFeedback(null)}
                />
              ) : null}
              <ReadOnlyRow label="APR" value={`${debt.apr}%`} />
              <ReadOnlyRow
                label="Minimum payment"
                value={`£${debt.minimumPayment.toFixed(2)}`}
              />
              {(debt.type === 'loan' || debt.type === 'bnpl') ? (
                <View style={{ marginBottom: theme.spacing.sm }}>
                  <ReadOnlyRow
                    label="Estimated remaining term"
                    value={
                      loanPayoffMonthsReadOnly
                        ? `~${loanPayoffMonthsReadOnly.months} months`
                        : '—'
                    }
                  />
                  {loanPayoffMonthsReadOnly ? (
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.textMuted,
                        marginTop: 4,
                        lineHeight: 18,
                      }}
                    >
                      Based on your balance, APR and minimum payment.
                    </Text>
                  ) : (
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.textMuted,
                        marginTop: 4,
                        lineHeight: 18,
                      }}
                    >
                      We can&apos;t estimate until your minimum covers at least
                      one month&apos;s interest — check APR and payment.
                    </Text>
                  )}
                </View>
              ) : null}

              {debt.type === 'credit_card' ? (
                <>
                  <Text
                    style={{
                      ...theme.typography.headingMedium,
                      color: theme.colors.textPrimary,
                      marginTop: theme.spacing.md,
                      marginBottom: theme.spacing.sm,
                    }}
                  >
                    0% and standard APR
                  </Text>
                  {debt.interestFreeUntil ? (
                    <>
                      <ReadOnlyRow
                        label="0% interest until"
                        value={new Date(debt.interestFreeUntil).toLocaleDateString(
                          undefined,
                          {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          }
                        )}
                      />
                      <ReadOnlyRow
                        label="Standard APR after promo"
                        value={`${debt.standardApr ?? debt.apr}%`}
                      />
                    </>
                  ) : (
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.textMuted,
                        marginBottom: theme.spacing.sm,
                        lineHeight: 20,
                      }}
                    >
                      No interest-free period saved.
                    </Text>
                  )}
                  {ccPromoReadOnlyAnalysis &&
                  ccPromoReadOnlyAnalysis.kind !== 'not_credit_card' ? (
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.textSecondary,
                        marginBottom: theme.spacing.md,
                        marginTop: theme.spacing.xs,
                        lineHeight: 20,
                      }}
                    >
                      {creditCardOutlookExplanation(ccPromoReadOnlyAnalysis)}
                    </Text>
                  ) : null}
                  <Text
                    style={{
                      ...theme.typography.headingMedium,
                      color: theme.colors.textPrimary,
                      marginTop: theme.spacing.sm,
                      marginBottom: theme.spacing.sm,
                    }}
                  >
                    Balance transfer (model)
                  </Text>
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textMuted,
                      marginBottom: theme.spacing.sm,
                      lineHeight: 20,
                    }}
                  >
                    Used in repayment simulations when a 0% period ends with a balance
                    still owed, or when the minimum would not cover interest. Editable
                    here — not a recommendation to transfer.
                  </Text>
                  <ReadOnlyRow
                    label="Balance transfer fee"
                    value={
                      debt.balanceTransferFeePercent != null
                        ? `${debt.balanceTransferFeePercent}%`
                        : '—'
                    }
                  />
                  <ReadOnlyRow
                    label="Minimum payment after transfer (% of balance)"
                    value={
                      debt.minimumPaymentPercent != null
                        ? `${debt.minimumPaymentPercent}%`
                        : '—'
                    }
                  />
                  <ReadOnlyRow
                    label="New 0% period length"
                    value={
                      debt.balanceTransferPromoMonths != null
                        ? `${debt.balanceTransferPromoMonths} months`
                        : '—'
                    }
                  />
                  {ccSimReadOnly ? (
                    <>
                      <Text
                        style={{
                          ...theme.typography.headingMedium,
                          color: theme.colors.textPrimary,
                          marginTop: theme.spacing.md,
                          marginBottom: theme.spacing.sm,
                        }}
                      >
                        Compare paths
                      </Text>
                      <CreditCardPathComparisonChart
                        simDebt={ccSimReadOnly}
                        promoOutlook={ccPromoReadOnlyAnalysis}
                        visualPulseKey={ccChartPulseKey}
                      />
                    </>
                  ) : null}
                </>
              ) : null}

              <Text
                style={{
                  ...theme.typography.headingMedium,
                  color: theme.colors.textPrimary,
                  marginTop: theme.spacing.md,
                  marginBottom: theme.spacing.sm,
                }}
              >
                Overpayment
              </Text>
              <ReadOnlyRow
                label="Allow overpayments"
                value={debt.overpaymentAllowed !== false ? 'Yes' : 'No'}
              />
              {(debt.type === 'loan' || debt.type === 'bnpl') &&
              debt.overpaymentAllowed !== false ? (
                <ReadOnlyRow
                  label="Overpayment behaviour"
                  value={overpayEffectLabel(debt.overpaymentEffect)}
                />
              ) : null}
              <ReadOnlyRow
                label="Overpayment fee"
                value={
                  debt.overpaymentFeePercent != null
                    ? `${debt.overpaymentFeePercent}%`
                    : '—'
                }
              />
              <ReadOnlyRow
                label="Early repayment charge"
                value={
                  debt.earlyRepaymentCharge != null
                    ? `£${debt.earlyRepaymentCharge.toFixed(2)}`
                    : '—'
                }
              />
            </Card>

            {(debt.type === 'loan' || debt.type === 'bnpl') && (
              <AtAGlancePageFootnote />
            )}
          </>
        ) : (
          <>
            {(debtType === 'loan' || debtType === 'bnpl') && (
              <AtAGlanceLoanCard
                model={loanGlanceDraft}
                emptyMessage="Enter balance, APR, minimum payment, and remaining term below — the summary appears when those are enough to build a schedule."
              />
            )}

            {debtType === 'loan' || debtType === 'bnpl' ? (
              <LoanRepaymentScheduleSection
                balanceStr={balanceStr}
                aprStr={aprStr}
                minStr={minStr}
                termMonthsStr={termMonthsStr}
                variant={debtType === 'bnpl' ? 'bnpl' : 'loan'}
              />
            ) : null}

            <Card style={{ marginBottom: theme.spacing.md }}>
              <Text
                style={{
                  ...theme.typography.headingMedium,
                  color: theme.colors.textPrimary,
                  marginBottom: theme.spacing.sm,
                }}
              >
                Debt & overpayment
              </Text>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textSecondary,
                  marginBottom: theme.spacing.sm,
                }}
              >
                Debt type
              </Text>
              {TYPES.map((t) => {
                const selected = debtType === t;
                return (
                  <TouchableOpacity
                    key={t}
                    onPress={() => setDebtType(t)}
                    style={{
                      paddingVertical: theme.spacing.md,
                      paddingHorizontal: theme.spacing.md,
                      marginBottom: theme.spacing.sm,
                      borderRadius: theme.radius.card,
                      borderWidth: 2,
                      borderColor: selected ? theme.colors.primary : theme.colors.border,
                      backgroundColor: selected ? theme.colors.tintPrimary : theme.colors.surface,
                    }}
                  >
                    <Text style={{ fontWeight: '600', color: theme.colors.textPrimary }}>
                      {typeLabel(t)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {coreDebtFields}
              {/* Fix 1 — arrears declaration. Kept deliberately visible so users who
                  have missed a payment can flip it on; we use this flag to suppress
                  optimisation prompts and promote free debt advice. */}
              <View
                style={{
                  marginTop: theme.spacing.sm,
                  marginBottom: theme.spacing.md,
                  padding: theme.spacing.md,
                  borderRadius: theme.radius.card,
                  backgroundColor: theme.colors.surfaceMuted,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <View style={{ flex: 1, marginRight: theme.spacing.sm }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        marginBottom: 2,
                      }}
                    >
                      <Text
                        style={{
                          ...theme.typography.body,
                          color: theme.colors.textPrimary,
                          fontWeight: '600',
                          marginRight: 6,
                        }}
                      >
                        Currently behind on payments
                      </Text>
                      <TermTooltip term="arrears" />
                    </View>
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.textSecondary,
                        lineHeight: 18,
                      }}
                    >
                      Turning this on changes Settle’s advice — we won’t push new
                      credit or aggressive overpayments.
                    </Text>
                  </View>
                  <Switch
                    value={isInArrears}
                    onValueChange={setIsInArrears}
                    trackColor={{ true: theme.colors.tintPrimaryStrong }}
                    thumbColor={theme.colors.surface}
                    accessibilityLabel="Flag this debt as in arrears"
                  />
                </View>
                {isInArrears ? (
                  <View style={{ marginTop: theme.spacing.sm }}>
                    <DebtHelpSignpost contextNote="Free, confidential debt advice before any new credit." />
                  </View>
                ) : null}
              </View>
              {debtType === 'credit_card' ? (
                <>
                  <Text
                    style={{
                      ...theme.typography.headingMedium,
                      color: theme.colors.textPrimary,
                      marginTop: theme.spacing.md,
                      marginBottom: theme.spacing.sm,
                    }}
                  >
                    Make this more accurate
                  </Text>
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textSecondary,
                      marginBottom: theme.spacing.sm,
                    }}
                  >
                    Is this balance mostly from:
                  </Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      gap: 8,
                      marginBottom: theme.spacing.md,
                    }}
                  >
                    {(
                      [
                        ['balance_transfer', 'Balance transfer'],
                        ['spending', 'Spending'],
                        ['unknown', 'Not sure'],
                      ] as const
                    ).map(([kind, label]) => {
                      const selected = ccBalanceKind === kind;
                      return (
                        <TouchableOpacity
                          key={kind}
                          onPress={() => {
                            setCcBalanceKind(kind);
                            bumpBalanceKindFeedback(kind);
                          }}
                          style={{
                            paddingVertical: 10,
                            paddingHorizontal: 14,
                            borderRadius: theme.radius.chip,
                            borderWidth: 2,
                            borderColor: selected
                              ? theme.colors.primary
                              : theme.colors.border,
                            backgroundColor: selected
                              ? theme.colors.tintPrimary
                              : theme.colors.surface,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: '600',
                              color: theme.colors.textPrimary,
                            }}
                          >
                            {label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <BalanceKindSelectionFeedback
                    kind={balanceKindFeedback?.kind ?? null}
                    replayKey={balanceKindFeedback?.token ?? 0}
                    onFadeOutComplete={() => setBalanceKindFeedback(null)}
                  />
                  <Text
                    style={{
                      ...theme.typography.headingMedium,
                      color: theme.colors.textPrimary,
                      marginTop: theme.spacing.sm,
                      marginBottom: theme.spacing.sm,
                    }}
                  >
                    0% and standard APR
                  </Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: theme.spacing.sm,
                    }}
                  >
                    <Text
                      style={{
                        flex: 1,
                        ...theme.typography.body,
                        color: theme.colors.textPrimary,
                      }}
                    >
                      0% interest period
                    </Text>
                    <Switch
                      value={zeroPct}
                      onValueChange={setZeroPct}
                      trackColor={{ true: theme.colors.tintPrimaryStrong }}
                      thumbColor={theme.colors.surface}
                    />
                  </View>
                  {zeroPct ? (
                    <>
                      <Text
                        style={{
                          ...theme.typography.caption,
                          color: theme.colors.textSecondary,
                        }}
                      >
                        Interest-free until (YYYY-MM-DD)
                      </Text>
                      <TextInput
                        value={interestFreeUntil}
                        onChangeText={setInterestFreeUntil}
                        placeholder="2026-06-30"
                        placeholderTextColor={theme.colors.textMuted}
                        style={fieldStyle}
                      />
                      <Text
                        style={{
                          ...theme.typography.caption,
                          color: theme.colors.textMuted,
                          marginBottom: theme.spacing.sm,
                        }}
                      >
                        After this date, standard APR applies to any remaining balance
                        unless the model assumes a transfer (see below).
                      </Text>
                      <Text
                        style={{
                          ...theme.typography.caption,
                          color: theme.colors.textSecondary,
                        }}
                      >
                        Standard APR after promo (%)
                      </Text>
                      <TextInput
                        value={standardAprStr}
                        onChangeText={(t) =>
                          setStandardAprStr(sanitiseMoneyInput(t))
                        }
                        keyboardType="decimal-pad"
                        style={fieldStyle}
                      />
                      <Text
                        style={{
                          ...theme.typography.caption,
                          color: theme.colors.textMuted,
                          marginBottom: theme.spacing.md,
                        }}
                      >
                        Used after the promo ends. An estimate is fine.
                      </Text>
                    </>
                  ) : null}
                  <Text
                    style={{
                      ...theme.typography.headingMedium,
                      color: theme.colors.textPrimary,
                      marginTop: theme.spacing.sm,
                      marginBottom: theme.spacing.sm,
                    }}
                  >
                    Balance transfer (model)
                  </Text>
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textMuted,
                      marginBottom: theme.spacing.sm,
                      lineHeight: 20,
                    }}
                  >
                    Used when a 0% period ends with a balance still owed, or when the
                    minimum would not cover interest after a promo. Editable here — not
                    a recommendation to transfer.
                  </Text>
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textSecondary,
                    }}
                  >
                    Balance transfer fee (%)
                  </Text>
                  <TextInput
                    value={btFeeStr}
                    onChangeText={(t) => setBtFeeStr(sanitiseMoneyInput(t))}
                    keyboardType="decimal-pad"
                    style={fieldStyle}
                    placeholder="4.99"
                    placeholderTextColor={theme.colors.textMuted}
                  />
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textSecondary,
                    }}
                  >
                    Minimum payment after transfer (% of balance)
                  </Text>
                  <TextInput
                    value={btMinPctStr}
                    onChangeText={(t) => setBtMinPctStr(sanitiseMoneyInput(t))}
                    keyboardType="decimal-pad"
                    style={fieldStyle}
                    placeholder="1"
                    placeholderTextColor={theme.colors.textMuted}
                  />
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textSecondary,
                    }}
                  >
                    New 0% period length (months)
                  </Text>
                  <TextInput
                    value={btPromoMonthsStr}
                    onChangeText={(t) =>
                      setBtPromoMonthsStr(t.replace(/[^0-9]/g, ''))
                    }
                    keyboardType="number-pad"
                    style={fieldStyle}
                    placeholder="18"
                    placeholderTextColor={theme.colors.textMuted}
                  />
                  {ccPromoDraftAnalysis &&
                  ccPromoDraftAnalysis.kind !== 'not_credit_card' ? (
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.textSecondary,
                        marginTop: theme.spacing.md,
                        lineHeight: 20,
                      }}
                    >
                      {creditCardOutlookExplanation(ccPromoDraftAnalysis)}
                    </Text>
                  ) : null}
                  {ccSimDraft ? (
                    <>
                      <Text
                        style={{
                          ...theme.typography.headingMedium,
                          color: theme.colors.textPrimary,
                          marginTop: theme.spacing.md,
                          marginBottom: theme.spacing.sm,
                        }}
                      >
                        Compare paths
                      </Text>
                      <CreditCardPathComparisonChart
                        simDebt={ccSimDraft}
                        promoOutlook={ccPromoDraftAnalysis}
                        visualPulseKey={ccChartPulseKey}
                      />
                    </>
                  ) : null}
                </>
              ) : null}
              {debtType === 'loan' || debtType === 'bnpl' ? (
                <>
                  <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
                    Remaining term (months)
                  </Text>
                  <TextInput
                    value={termMonthsStr}
                    onChangeText={(t) => setTermMonthsStr(t.replace(/[^0-9]/g, ''))}
                    keyboardType="number-pad"
                    style={fieldStyle}
                    placeholder={debtType === 'bnpl' ? 'e.g. 12' : 'e.g. 36'}
                    placeholderTextColor={theme.colors.textMuted}
                  />
                  <TouchableOpacity
                    onPress={suggestMinimumForTerm}
                    style={{ marginBottom: theme.spacing.sm }}
                  >
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.primary,
                        fontWeight: '600',
                      }}
                    >
                      Fill minimum with level payment for this term
                    </Text>
                  </TouchableOpacity>
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textMuted,
                      marginBottom: theme.spacing.md,
                      lineHeight: 20,
                    }}
                  >
                    {debtType === 'bnpl'
                      ? 'Number of payments left on your plan — required for the schedule. Use the links above to align term and payment.'
                      : 'Number of monthly payments left on your loan — required for the schedule. Use the links above to align term and payment.'}
                  </Text>
                </>
              ) : null}

              <Text
                style={{
                  ...theme.typography.headingMedium,
                  color: theme.colors.textPrimary,
                  marginTop: theme.spacing.sm,
                  marginBottom: theme.spacing.sm,
                }}
              >
                Overpayment
              </Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: theme.spacing.sm,
              }}
            >
              <Text style={{ flex: 1, ...theme.typography.body, color: theme.colors.textPrimary }}>
                Allow overpayments
              </Text>
              <Switch
                value={overpayAllow}
                onValueChange={setOverpayAllow}
                trackColor={{ true: theme.colors.tintPrimaryStrong }}
                thumbColor={theme.colors.surface}
              />
            </View>
            {overpayAllow ? (
              <>
                {debtType === 'loan' || debtType === 'bnpl' ? (
                  <>
                    <Text
                      style={{
                        ...theme.typography.headingMedium,
                        color: theme.colors.textPrimary,
                        marginTop: theme.spacing.md,
                        marginBottom: theme.spacing.sm,
                      }}
                    >
                      Overpayment behaviour
                    </Text>
                    {OVERPAY_EFFECTS.map(({ value, label }) => {
                      const selected = overpayEffect === value;
                      return (
                        <TouchableOpacity
                          key={value}
                          onPress={() => setOverpayEffect(value)}
                          style={{
                            paddingVertical: theme.spacing.md,
                            paddingHorizontal: theme.spacing.md,
                            marginBottom: theme.spacing.sm,
                            borderRadius: theme.radius.card,
                            borderWidth: 2,
                            borderColor: selected
                              ? theme.colors.primary
                              : theme.colors.border,
                            backgroundColor: selected
                              ? theme.colors.tintPrimary
                              : theme.colors.surface,
                          }}
                        >
                          <Text
                            style={{
                              fontWeight: '600',
                              color: theme.colors.textPrimary,
                            }}
                          >
                            {label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.textMuted,
                        marginBottom: theme.spacing.md,
                      }}
                    >
                      Different lenders apply overpayments differently. If unsure,
                      choose the closest option.
                    </Text>
                  </>
                ) : null}
                <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
                  Overpayment fee (%)
                </Text>
                <TextInput
                  value={overpayFeeStr}
                  onChangeText={(t) => setOverpayFeeStr(sanitiseMoneyInput(t))}
                  keyboardType="decimal-pad"
                  style={fieldStyle}
                  placeholder="Optional"
                  placeholderTextColor={theme.colors.textMuted}
                />
                <Text
                  style={{
                    ...theme.typography.caption,
                    color: theme.colors.textMuted,
                    marginBottom: theme.spacing.sm,
                  }}
                >
                  Some lenders charge fees for extra payments — an estimate is fine.
                </Text>
              </>
            ) : null}
            <Text style={{ ...theme.typography.caption, color: theme.colors.textSecondary }}>
              Early repayment charge (£)
            </Text>
            <TextInput
              value={earlyChargeStr}
              onChangeText={(t) => setEarlyChargeStr(sanitiseMoneyInput(t))}
              keyboardType="decimal-pad"
              style={fieldStyle}
              placeholder="Optional — for your notes"
              placeholderTextColor={theme.colors.textMuted}
            />
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                marginBottom: theme.spacing.lg,
              }}
            >
              We don&apos;t add this month-by-month; it&apos;s here so you remember to check
              your agreement.
            </Text>
            </Card>

            <TouchableOpacity
              onPress={cancelEditingDetails}
              style={{
                alignSelf: 'flex-start',
                marginBottom: theme.spacing.md,
                paddingVertical: theme.spacing.sm,
              }}
            >
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontWeight: '600',
                  fontSize: 16,
                }}
              >
                Cancel editing
              </Text>
            </TouchableOpacity>

            <PrimaryButton
              title="Save changes"
              onPress={() => void handleSave()}
              loading={saving}
              disabled={saving}
            />

            {(debtType === 'loan' || debtType === 'bnpl') && (
              <AtAGlancePageFootnote />
            )}
          </>
        )}
      </ScrollView>
    </ScreenSafeArea>
  );
};
