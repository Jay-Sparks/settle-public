import React, { useCallback, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { CandidateDebt } from '@debtwise/core';
import {
  buildFirstDebtCandidate,
  newOnboardingFirstDebtId,
  type OnboardingDebtType,
  type OnboardingLoanOverpaymentEffect,
} from '../../debt/firstSessionDebt';
import { theme } from '../../ui/theme';
import { ScreenSafeArea } from '../../ui/ScreenSafeArea';
import { PrimaryButton } from '../../ui/PrimaryButton';
import { DebtHelpSignpost } from '../../components/DebtHelpSignpost';
import { LegalFooter } from '../../components/LegalFooter';
import { OPEN_BANKING_PROVIDER_DISCLOSURE } from '../../copy/productPositioning';

/**
 * Unified debts capture screen. Used in two places:
 *
 * 1. Pre-auth onboarding (default props): user types their initial debts and
 *    optionally asks us to scan their bank after sign-up.
 * 2. Post-auth bank-scan review (customised props): user reviews the debts we
 *    spotted from their bank, edits/removes as needed, and merges them into
 *    their saved portfolio in a single write.
 *
 * Same row UI, same validation, same "+ Add another debt" affordance — we
 * never send users to a different one-debt-at-a-time flow for bank-detected
 * rows, which previously produced an awkward split experience and a silent
 * data-wipe bug.
 */

type DraftRow = {
  id: string;
  name: string;
  type: OnboardingDebtType;
  balance: string;
  apr: string;
  minimumPayment: string;
  isInArrears: boolean;
  /** Progressive disclosure — optional strategy fields below. */
  advancedExpanded: boolean;
  /** Credit card: 0% / interest-free promo. */
  hasZeroPctPromo: boolean;
  promoEndDate: string;
  /** Loan: how extra payments apply in our model. */
  overpaymentEffect: OnboardingLoanOverpaymentEffect;
};

type Props = {
  /** Debts already captured (pre-auth resume) OR candidates to review (post-auth). */
  initialDebts: CandidateDebt[];
  /** Whether the user previously asked us to scan their bank after sign-up. */
  initialPendingOpenBanking?: boolean;
  onBack: () => void;
  /**
   * Continue callback. `pendingOpenBanking` is the current state of the
   * inline OB invite (only meaningful when `showOpenBankingInvite` is true).
   */
  onContinue: (debts: CandidateDebt[], pendingOpenBanking: boolean) => void;
  /** Override the default heading copy. */
  title?: string;
  /** Override the default intro copy under the heading. */
  subtitle?: string;
  /** Override the label on the primary CTA (default: "See my plan"). */
  continueLabel?: string;
  /** When false, the inline "Link your bank" invite is hidden. */
  showOpenBankingInvite?: boolean;
  /** Optional element rendered above the rows (e.g. bank-sync status). */
  introBanner?: React.ReactNode;
  /** Override the label on the back link (default: "← Back"). */
  backLabel?: string;
  /** Optional secondary action rendered below the primary CTA. */
  secondaryAction?: { label: string; onPress: () => void };
  /** When true, start with an empty row even if initialDebts is empty. Default true. */
  autoSeedEmptyRow?: boolean;
};

const NEW_ROW = (): DraftRow => ({
  id: newOnboardingFirstDebtId(),
  name: '',
  type: 'credit_card',
  balance: '',
  apr: '',
  minimumPayment: '',
  isInArrears: false,
  advancedExpanded: false,
  hasZeroPctPromo: false,
  promoEndDate: '',
  overpaymentEffect: 'reduce_term',
});

function debtToDraft(d: CandidateDebt): DraftRow {
  const type: OnboardingDebtType =
    d.type === 'loan' ? 'loan' : 'credit_card';
  // We intentionally render zero APR / zero minimum as an empty string. This
  // covers bank-detected rows where "0" almost always means "we couldn't read
  // it" rather than a confirmed zero — the user is prompted to fill it in.
  // In the rare pre-auth resume with a genuine 0% intro APR, the user just
  // re-enters 0.
  const hasPromo = Boolean(d.interestFreeUntil?.trim());
  const overpaymentEffect: OnboardingLoanOverpaymentEffect =
    d.overpaymentEffect === 'reduce_payment' ? 'reduce_payment' : 'reduce_term';

  return {
    id: d.id,
    name: d.name,
    type,
    balance: d.balance > 0 ? String(d.balance) : '',
    apr: Number.isFinite(d.apr) && d.apr > 0 ? String(d.apr) : '',
    minimumPayment:
      Number.isFinite(d.minimumPayment) && d.minimumPayment > 0
        ? String(d.minimumPayment)
        : '',
    isInArrears: d.isInArrears === true,
    advancedExpanded: false,
    hasZeroPctPromo: hasPromo,
    promoEndDate: hasPromo && d.interestFreeUntil
      ? d.interestFreeUntil.slice(0, 10)
      : '',
    overpaymentEffect,
  };
}

const TYPE_OPTIONS: { id: OnboardingDebtType; label: string; hint: string }[] = [
  { id: 'credit_card', label: 'Credit card', hint: 'Revolving — minimum varies with balance' },
  { id: 'loan', label: 'Loan', hint: 'Fixed term — same payment each month' },
];

function fieldStyle(error: boolean) {
  return {
    ...theme.field,
    borderWidth: error ? 1 : theme.field.borderWidth,
    borderColor: error ? theme.colors.error : theme.field.borderColor,
    marginBottom: theme.spacing.xs,
  } as const;
}

export const OnboardingDebtsListScreen: React.FC<Props> = ({
  initialDebts,
  initialPendingOpenBanking = false,
  onBack,
  onContinue,
  title,
  subtitle,
  continueLabel = 'See my plan',
  showOpenBankingInvite = true,
  introBanner,
  backLabel = '← Back',
  secondaryAction,
  autoSeedEmptyRow = true,
}) => {
  const [rows, setRows] = useState<DraftRow[]>(() => {
    if (initialDebts.length > 0) return initialDebts.map(debtToDraft);
    return autoSeedEmptyRow ? [NEW_ROW()] : [];
  });
  const [pendingOpenBanking, setPendingOpenBanking] = useState(
    initialPendingOpenBanking
  );
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  const updateRow = useCallback(
    (id: string, patch: Partial<DraftRow>) => {
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
      // Clear inline error when the user edits the row.
      setRowErrors((prev) => {
        if (!prev[id]) return prev;
        const { [id]: _, ...rest } = prev;
        return rest;
      });
    },
    []
  );

  const removeRow = useCallback((id: string) => {
    setRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.id !== id)));
    setRowErrors((prev) => {
      const { [id]: _, ...rest } = prev;
      return rest;
    });
  }, []);

  const addRow = useCallback(() => {
    setRows((prev) => [...prev, NEW_ROW()]);
  }, []);

  const anyArrears = useMemo(() => rows.some((r) => r.isInArrears), [rows]);

  const handleContinue = useCallback(() => {
    setGlobalError(null);
    const errors: Record<string, string> = {};
    const built: CandidateDebt[] = [];
    for (const row of rows) {
      if (row.type === 'credit_card' && row.hasZeroPctPromo) {
        const raw = row.promoEndDate.trim();
        if (!raw) {
          errors[row.id] =
            'Enter when your 0% period ends, or turn off the 0% promotional option.';
          continue;
        }
        const parsed = new Date(`${raw}T12:00:00`);
        if (Number.isNaN(parsed.getTime())) {
          errors[row.id] = 'Use a valid promo end date (YYYY-MM-DD).';
          continue;
        }
      }

      const debt = buildFirstDebtCandidate(
        {
          name: row.name,
          balance: row.balance,
          apr: row.apr,
          minimumPayment: row.minimumPayment,
          type: row.type,
          isInArrears: row.isInArrears,
          hasZeroPctPromo: row.type === 'credit_card' ? row.hasZeroPctPromo : false,
          promoEndDate: row.type === 'credit_card' ? row.promoEndDate : undefined,
          overpaymentEffect:
            row.type === 'loan' ? row.overpaymentEffect : undefined,
        },
        row.id
      );
      if (!debt) {
        errors[row.id] =
          'Enter a positive balance, APR (0 or more), and minimum payment.';
      } else {
        built.push(debt);
      }
    }
    if (Object.keys(errors).length > 0) {
      setRowErrors(errors);
      setGlobalError(
        rows.length === 1
          ? 'Fill in this debt to see your plan.'
          : 'Fix the highlighted debts to see your plan.'
      );
      return;
    }
    if (built.length === 0) {
      setGlobalError('Add at least one debt to see your plan.');
      return;
    }
    onContinue(built, pendingOpenBanking);
  }, [rows, pendingOpenBanking, onContinue]);

  return (
    <ScreenSafeArea style={{ flex: 1, paddingVertical: theme.spacing.md }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity onPress={onBack} style={{ marginBottom: theme.spacing.md }}>
          <Text style={{ color: theme.colors.primary, fontWeight: '600' }}>
            {backLabel}
          </Text>
        </TouchableOpacity>

        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: theme.spacing.xs,
          }}
        >
          {title ?? (rows.length === 1 ? 'Add your debts' : 'Your debts')}
        </Text>
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textMuted,
            marginBottom: theme.spacing.md,
            lineHeight: 18,
          }}
        >
          {subtitle ??
            'Estimates are fine — you can refine these later. Add as many as you have.'}
        </Text>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: theme.spacing.xl }}
        >
          {introBanner ? (
            <View style={{ marginBottom: theme.spacing.md }}>{introBanner}</View>
          ) : null}
          {rows.map((row, index) => {
            const error = rowErrors[row.id];
            return (
              <View
                key={row.id}
                style={{
                  borderWidth: 1,
                  borderColor: error
                    ? theme.colors.error
                    : theme.colors.border,
                  borderRadius: theme.radius.card,
                  padding: theme.spacing.md,
                  marginBottom: theme.spacing.md,
                  backgroundColor: theme.colors.surface,
                }}
              >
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
                      ...theme.typography.body,
                      color: theme.colors.textSecondary,
                      fontWeight: '700',
                    }}
                  >
                    Debt {index + 1}
                  </Text>
                  {rows.length > 1 ? (
                    <TouchableOpacity
                      onPress={() => removeRow(row.id)}
                      accessibilityLabel={`Remove debt ${index + 1}`}
                    >
                      <Text
                        style={{
                          color: theme.colors.primary,
                          fontWeight: '600',
                        }}
                      >
                        Remove
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                <Text style={labelStyle}>Name</Text>
                <TextInput
                  style={fieldStyle(false)}
                  placeholder="e.g. Barclaycard"
                  placeholderTextColor={theme.colors.textMuted}
                  value={row.name}
                  onChangeText={(t) => updateRow(row.id, { name: t })}
                  autoCapitalize="sentences"
                />

                <Text style={labelStyle}>Type</Text>
                <View
                  style={{
                    flexDirection: 'row',
                    marginBottom: theme.spacing.sm,
                  }}
                >
                  {TYPE_OPTIONS.map((opt) => {
                    const selected = row.type === opt.id;
                    return (
                      <TouchableOpacity
                        key={opt.id}
                        onPress={() =>
                          updateRow(row.id, {
                            type: opt.id,
                            hasZeroPctPromo: false,
                            promoEndDate: '',
                          })
                        }
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        style={{
                          flex: 1,
                          paddingVertical: theme.spacing.sm,
                          paddingHorizontal: theme.spacing.sm,
                          marginRight:
                            opt.id === 'credit_card' ? theme.spacing.xs : 0,
                          borderRadius: theme.radius.button,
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
                            ...theme.typography.body,
                            color: theme.colors.textPrimary,
                            fontWeight: '600',
                          }}
                        >
                          {opt.label}
                        </Text>
                        <Text
                          style={{
                            ...theme.typography.caption,
                            color: theme.colors.textSecondary,
                            marginTop: 2,
                            lineHeight: 16,
                          }}
                        >
                          {opt.hint}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={labelStyle}>Balance (£)</Text>
                <TextInput
                  style={fieldStyle(false)}
                  placeholder="e.g. 3200"
                  placeholderTextColor={theme.colors.textMuted}
                  value={row.balance}
                  onChangeText={(t) =>
                    updateRow(row.id, { balance: t.replace(/[^0-9.]/g, '') })
                  }
                  keyboardType="decimal-pad"
                />

                <Text style={labelStyle}>APR (%)</Text>
                <TextInput
                  style={fieldStyle(false)}
                  placeholder="e.g. 22.9"
                  placeholderTextColor={theme.colors.textMuted}
                  value={row.apr}
                  onChangeText={(t) =>
                    updateRow(row.id, { apr: t.replace(/[^0-9.]/g, '') })
                  }
                  keyboardType="decimal-pad"
                />
                {row.type === 'credit_card' ? (
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textMuted,
                      marginBottom: theme.spacing.sm,
                      lineHeight: 18,
                    }}
                  >
                    Use the rate that applies after any promotional period ends
                    (from your statement).
                  </Text>
                ) : null}
                <TouchableOpacity
                  onPress={() => updateRow(row.id, { apr: '20' })}
                  accessibilityLabel="Use a typical credit card APR"
                  style={{
                    alignSelf: 'flex-start',
                    paddingVertical: 4,
                    marginBottom: theme.spacing.sm,
                  }}
                >
                  <Text
                    style={{
                      color: theme.colors.primary,
                      ...theme.typography.caption,
                      fontWeight: '600',
                    }}
                  >
                    Not sure? Use 20%
                  </Text>
                </TouchableOpacity>

                <Text style={labelStyle}>Minimum payment (£/month)</Text>
                <TextInput
                  style={fieldStyle(false)}
                  placeholder="e.g. 65"
                  placeholderTextColor={theme.colors.textMuted}
                  value={row.minimumPayment}
                  onChangeText={(t) =>
                    updateRow(row.id, {
                      minimumPayment: t.replace(/[^0-9.]/g, ''),
                    })
                  }
                  keyboardType="decimal-pad"
                />

                {row.type === 'credit_card' ? (
                  <View style={{ marginBottom: theme.spacing.md }}>
                    <Text
                      style={{
                        ...theme.typography.body,
                        color: theme.colors.textPrimary,
                        fontWeight: '600',
                        marginBottom: theme.spacing.xs,
                      }}
                    >
                      Do you currently have a 0% promotional rate?
                    </Text>
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.textSecondary,
                        marginBottom: theme.spacing.sm,
                        lineHeight: 18,
                      }}
                    >
                      If yes, we use the APR above as the rate after your promo
                      ends.
                    </Text>
                    <View
                      style={{
                        flexDirection: 'row',
                        marginBottom: row.hasZeroPctPromo ? theme.spacing.sm : 0,
                      }}
                    >
                      {(
                        [
                          { id: false as const, label: 'No' },
                          { id: true as const, label: 'Yes' },
                        ] as const
                      ).map((opt, i) => {
                        const selected = row.hasZeroPctPromo === opt.id;
                        return (
                          <TouchableOpacity
                            key={String(opt.id)}
                            onPress={() =>
                              updateRow(row.id, {
                                hasZeroPctPromo: opt.id,
                                ...(!opt.id ? { promoEndDate: '' } : {}),
                              })
                            }
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            style={{
                              flex: 1,
                              paddingVertical: theme.spacing.sm,
                              paddingHorizontal: theme.spacing.sm,
                              marginRight: i === 0 ? theme.spacing.xs : 0,
                              borderRadius: theme.radius.button,
                              borderWidth: 2,
                              borderColor: selected
                                ? theme.colors.primary
                                : theme.colors.border,
                              backgroundColor: selected
                                ? theme.colors.tintPrimary
                                : theme.colors.surface,
                              alignItems: 'center',
                            }}
                          >
                            <Text
                              style={{
                                ...theme.typography.body,
                                color: theme.colors.textPrimary,
                                fontWeight: '700',
                              }}
                            >
                              {opt.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {row.hasZeroPctPromo ? (
                      <>
                        <Text style={labelStyle}>Promo ends (YYYY-MM-DD)</Text>
                        <TextInput
                          style={fieldStyle(false)}
                          placeholder="e.g. 2026-12-31"
                          placeholderTextColor={theme.colors.textMuted}
                          value={row.promoEndDate}
                          onChangeText={(t) =>
                            updateRow(row.id, {
                              promoEndDate: t
                                .replace(/[^0-9-]/g, '')
                                .slice(0, 10),
                            })
                          }
                          keyboardType="numbers-and-punctuation"
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                      </>
                    ) : null}
                  </View>
                ) : null}

                {row.type === 'loan' ? (
                  <>
                    <TouchableOpacity
                      onPress={() =>
                        updateRow(row.id, {
                          advancedExpanded: !row.advancedExpanded,
                        })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={
                        row.advancedExpanded
                          ? 'Hide improve your payoff estimate options'
                          : 'Show options to improve your payoff estimate'
                      }
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingVertical: theme.spacing.sm,
                        marginTop: theme.spacing.xs,
                        marginBottom: row.advancedExpanded ? theme.spacing.sm : 0,
                      }}
                    >
                      <Text
                        style={{
                          ...theme.typography.body,
                          color: theme.colors.primary,
                          fontWeight: '700',
                        }}
                      >
                        Improve your payoff estimate
                      </Text>
                      <Text
                        style={{
                          color: theme.colors.primary,
                          fontWeight: '700',
                          fontSize: 14,
                        }}
                      >
                        {row.advancedExpanded ? '▼' : '▶'}
                      </Text>
                    </TouchableOpacity>

                    {row.advancedExpanded ? (
                      <View
                        style={{
                          borderLeftWidth: 3,
                          borderLeftColor: theme.colors.primary,
                          paddingLeft: theme.spacing.md,
                          marginBottom: theme.spacing.md,
                        }}
                      >
                        <Text
                          style={{
                            ...theme.typography.body,
                            color: theme.colors.textPrimary,
                            fontWeight: '600',
                            marginBottom: theme.spacing.xs,
                          }}
                        >
                          If you overpay, extra payments…
                        </Text>
                        {(
                          [
                            {
                              id: 'reduce_term' as const,
                              title: 'Shorten the loan term',
                              hint: 'Monthly payment stays the same; you finish sooner.',
                            },
                            {
                              id: 'reduce_payment' as const,
                              title: 'Lower your monthly payment',
                              hint: 'Term stays similar; each payment gets smaller.',
                            },
                          ] as const
                        ).map((opt) => {
                          const selected = row.overpaymentEffect === opt.id;
                          return (
                            <TouchableOpacity
                              key={opt.id}
                              onPress={() =>
                                updateRow(row.id, { overpaymentEffect: opt.id })
                              }
                              accessibilityRole="radio"
                              accessibilityState={{ selected }}
                              style={{
                                paddingVertical: theme.spacing.sm,
                                paddingHorizontal: theme.spacing.sm,
                                marginBottom: theme.spacing.xs,
                                borderRadius: theme.radius.button,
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
                                  ...theme.typography.body,
                                  color: theme.colors.textPrimary,
                                  fontWeight: '600',
                                }}
                              >
                                {opt.title}
                              </Text>
                              <Text
                                style={{
                                  ...theme.typography.caption,
                                  color: theme.colors.textSecondary,
                                  marginTop: 2,
                                  lineHeight: 16,
                                }}
                              >
                                {opt.hint}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ) : null}
                  </>
                ) : null}

                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: theme.colors.surfaceMuted,
                    borderRadius: theme.radius.button,
                    paddingVertical: theme.spacing.sm,
                    paddingHorizontal: theme.spacing.sm,
                    marginTop: theme.spacing.sm,
                  }}
                >
                  <View style={{ flex: 1, paddingRight: theme.spacing.sm }}>
                    <Text
                      style={{
                        ...theme.typography.body,
                        color: theme.colors.textPrimary,
                        fontWeight: '600',
                      }}
                    >
                      Currently behind on payments
                    </Text>
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.textSecondary,
                        marginTop: 2,
                        lineHeight: 18,
                      }}
                    >
                      Tells us to focus on stabilising before suggesting any
                      changes.
                    </Text>
                  </View>
                  <Switch
                    value={row.isInArrears}
                    onValueChange={(v) => updateRow(row.id, { isInArrears: v })}
                    accessibilityLabel="I am behind on payments on this debt"
                    trackColor={{ true: theme.colors.tintPrimaryStrong }}
                    thumbColor={theme.colors.surface}
                  />
                </View>

                {error ? (
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.error,
                      marginTop: theme.spacing.sm,
                    }}
                  >
                    {error}
                  </Text>
                ) : null}
              </View>
            );
          })}

          <TouchableOpacity
            onPress={addRow}
            accessibilityLabel="Add another debt"
            style={{
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: theme.colors.primary,
              borderRadius: theme.radius.card,
              padding: theme.spacing.md,
              alignItems: 'center',
              marginBottom: theme.spacing.md,
            }}
          >
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.primary,
                fontWeight: '700',
              }}
            >
              + Add another debt
            </Text>
            <Text
              style={{
                color: theme.colors.textSecondary,
                ...theme.typography.caption,
                marginTop: 2,
              }}
            >
              You can have as many as you need.
            </Text>
          </TouchableOpacity>

          {showOpenBankingInvite ? (
            <View
              style={{
                borderWidth: 1,
                borderColor: pendingOpenBanking
                  ? theme.colors.primary
                  : theme.colors.border,
                backgroundColor: pendingOpenBanking
                  ? theme.colors.tintPrimary
                  : theme.colors.surface,
                borderRadius: theme.radius.card,
                padding: theme.spacing.md,
                marginBottom: theme.spacing.md,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <View style={{ flex: 1, paddingRight: theme.spacing.sm }}>
                  <Text
                    style={{
                      ...theme.typography.body,
                      color: theme.colors.textPrimary,
                      fontWeight: '700',
                    }}
                  >
                    Link your bank to find any other debts
                  </Text>
                  <Text
                    style={{
                      ...theme.typography.caption,
                      color: theme.colors.textSecondary,
                      marginTop: 4,
                      lineHeight: 18,
                    }}
                  >
                    Optional. Read-only Open Banking — we’ll suggest debts we spot
                    after you create your account, and you can review each one.
                  </Text>
                </View>
                <Switch
                  value={pendingOpenBanking}
                  onValueChange={setPendingOpenBanking}
                  accessibilityLabel="Scan my bank for other debts after sign-up"
                  trackColor={{ true: theme.colors.tintPrimaryStrong }}
                  thumbColor={theme.colors.surface}
                />
              </View>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textMuted,
                  marginTop: theme.spacing.sm,
                  lineHeight: 18,
                }}
              >
                {OPEN_BANKING_PROVIDER_DISCLOSURE}
              </Text>
            </View>
          ) : null}

          {/* Debt-help signpost is ALWAYS rendered on this screen so users
              who haven't yet self-declared arrears still have a passive entry
              point to free help. When any row IS in arrears, we switch to
              the fuller version with an empathetic context note. */}
          <View style={{ marginBottom: theme.spacing.md }}>
            <DebtHelpSignpost
              compact={!anyArrears}
              contextNote={
                anyArrears
                  ? 'If repayments feel unmanageable, these UK non-profits can talk through options with you for free.'
                  : undefined
              }
            />
          </View>

          {globalError ? (
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.error,
                marginBottom: theme.spacing.sm,
              }}
            >
              {globalError}
            </Text>
          ) : null}

          <PrimaryButton title={continueLabel} onPress={handleContinue} />

          {secondaryAction ? (
            <TouchableOpacity
              onPress={secondaryAction.onPress}
              style={{ marginTop: theme.spacing.md, alignSelf: 'center' }}
              accessibilityLabel={secondaryAction.label}
            >
              <Text
                style={{
                  ...theme.typography.body,
                  color: theme.colors.primary,
                  fontWeight: '600',
                }}
              >
                {secondaryAction.label}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Pre-auth surfaces always expose Privacy / Terms. We show the
              footer in both modes (pre-auth typed capture and post-auth bank
              review) — it's cheap, consistent, and useful for the sceptical
              user. */}
          <LegalFooter />
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenSafeArea>
  );
};

const labelStyle = {
  ...theme.typography.caption,
  color: theme.colors.textSecondary,
  marginBottom: 4,
} as const;
