import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../ui/theme';
import type { SpareCashDuration } from '../hooks/useSpareCashCommitment';
import { labelForDuration } from '../hooks/useSpareCashCommitment';

/**
 * SpareCashCommitmentSheet — shared sheet that replaces the old
 * "Add £X to your debt" one-shot button.
 *
 * Panel-review Fix 4 surfaced that the old flow let the user commit recurring
 * spare cash without stating how long the commitment was for, and without an
 * obvious undo. This sheet enforces an explicit duration and exposes a Pause
 * action any time an existing commitment is visible.
 *
 * Three duration tiers map to the underlying commitment store:
 *   - Just this month    — auto-expires in ~30 days.
 *   - Steady monthly     — remains until the user adjusts.
 *   - Until I change it  — identical semantics; clearer for indefinite savers.
 *
 * The sheet is intentionally modal+scrim (not inline) so the duration choice
 * can never be missed when the amount is being set.
 */

type Props = {
  visible: boolean;
  suggestedAmount: number;
  currentAmount: number;
  currentDuration: SpareCashDuration | null;
  /** Epoch millis the current commitment was started/last-changed. Used to
   * render a "still a fit?" reminder for long-running open-ended commitments
   * (see Panel-review retention risk: until_i_change drift). */
  currentStartedAt?: number | null;
  /** Is the current commitment paused? When true we surface the "Resume at
   * £X/mo" CTA instead of "Pause", so paused commitments remain
   * re-promptable and don't silently die at amount=0. */
  isPaused?: boolean;
  /** Amount the user was committing to before they paused. Used to seed
   * the amount field and label the resume CTA. */
  pausedOriginalAmount?: number | null;
  onClose: () => void;
  onCommit: (amount: number, duration: SpareCashDuration) => void;
  onPause: () => void;
  onResume?: () => void;
  onClear: () => void;
};

const REVIEW_PROMPT_THRESHOLD_DAYS = 90;

const DURATIONS: Array<{
  key: SpareCashDuration;
  hint: string;
}> = [
  {
    key: 'just_this_month',
    hint: 'We’ll revert to £0 automatically after about 30 days.',
  },
  {
    key: 'steady',
    hint: 'Stays until you change it. You can pause any time.',
  },
  {
    key: 'until_i_change',
    hint: 'Same as steady, but framed for longer horizons.',
  },
];

export const SpareCashCommitmentSheet: React.FC<Props> = ({
  visible,
  suggestedAmount,
  currentAmount,
  currentDuration,
  currentStartedAt,
  isPaused,
  pausedOriginalAmount,
  onClose,
  onCommit,
  onPause,
  onResume,
  onClear,
}) => {
  const [amountText, setAmountText] = useState('');
  const [duration, setDuration] = useState<SpareCashDuration>(
    currentDuration ?? 'just_this_month'
  );

  useEffect(() => {
    if (!visible) return;
    // When paused, seed from the remembered `originalAmount` so the user can
    // resume where they left off instead of starting blank. This closes the
    // "paused commitments silently die at £0" loop gap.
    const seed =
      currentAmount > 0
        ? String(Math.round(currentAmount))
        : isPaused && pausedOriginalAmount && pausedOriginalAmount > 0
          ? String(Math.round(pausedOriginalAmount))
          : suggestedAmount > 0
            ? String(Math.round(suggestedAmount))
            : '';
    setAmountText(seed);
    setDuration(currentDuration ?? 'just_this_month');
  }, [
    visible,
    suggestedAmount,
    currentAmount,
    currentDuration,
    isPaused,
    pausedOriginalAmount,
  ]);

  const parsedAmount = (() => {
    const raw = amountText.replace(/[^0-9.]/g, '');
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0, Math.min(500, Math.round(n / 5) * 5)) : 0;
  })();

  const commitmentAgeDays =
    currentStartedAt && currentStartedAt > 0
      ? Math.floor((Date.now() - currentStartedAt) / (24 * 60 * 60 * 1000))
      : 0;
  const isOpenEndedCommitment =
    (currentAmount > 0 || isPaused === true) &&
    (currentDuration === 'steady' || currentDuration === 'until_i_change');
  const showReviewPrompt =
    isOpenEndedCommitment && commitmentAgeDays >= REVIEW_PROMPT_THRESHOLD_DAYS;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close"
        style={{
          flex: 1,
          padding: theme.spacing.md,
          backgroundColor: 'rgba(0,0,0,0.45)',
          justifyContent: 'flex-end',
        }}
      >
        <Pressable
          onPress={() => {
            /* swallow */
          }}
          style={{
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.card,
            padding: theme.spacing.md,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              marginBottom: 6,
            }}
          >
            <Ionicons
              name="cash-outline"
              size={18}
              color={theme.colors.primary}
              style={{ marginRight: 6 }}
            />
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.primary,
                fontWeight: '700',
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              Extra spare cash
            </Text>
          </View>
          <Text
            style={{
              fontSize: 18,
              fontWeight: '700',
              color: theme.colors.textPrimary,
              marginBottom: 4,
            }}
          >
            Choose an amount and a duration
          </Text>
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textSecondary,
              lineHeight: 22,
              marginBottom: theme.spacing.md,
            }}
          >
            Only commit what’s comfortable after priority bills, food, and a
            small buffer. You can pause or undo any time.
          </Text>
          {isPaused && pausedOriginalAmount && pausedOriginalAmount > 0 ? (
            <View
              style={{
                padding: 12,
                borderRadius: theme.radius.card,
                backgroundColor: theme.colors.surfaceMuted,
                borderWidth: 1,
                borderColor: theme.colors.border,
                marginBottom: theme.spacing.md,
              }}
              accessibilityRole="summary"
              accessibilityLabel="Spare cash commitment is paused"
            >
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textMuted,
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                  marginBottom: 4,
                }}
              >
                Currently paused
              </Text>
              <Text
                style={{
                  ...theme.typography.body,
                  color: theme.colors.textPrimary,
                  lineHeight: 20,
                }}
              >
                {`You paused £${Math.round(
                  pausedOriginalAmount
                )}/mo. Resume it, adjust the amount, or remove it below.`}
              </Text>
            </View>
          ) : null}
          {showReviewPrompt ? (
            <View
              style={{
                padding: 12,
                borderRadius: theme.radius.card,
                backgroundColor: '#FEF3C7',
                borderWidth: 1,
                borderColor: '#FDE68A',
                marginBottom: theme.spacing.md,
              }}
              accessibilityRole="summary"
              accessibilityLabel="Still a fit? 90-day spare cash check-in"
            >
              <Text
                style={{
                  ...theme.typography.caption,
                  color: '#92400E',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                  marginBottom: 4,
                }}
              >
                Still a fit?
              </Text>
              <Text
                style={{
                  ...theme.typography.body,
                  color: '#92400E',
                  lineHeight: 20,
                }}
              >
                {`You set this ${commitmentAgeDays} days ago. Circumstances change — re-confirm, lower it, or pause below.`}
              </Text>
            </View>
          ) : null}
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textMuted,
              marginBottom: 4,
            }}
          >
            Amount (£, whole pounds, in £5 steps)
          </Text>
          <TextInput
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={theme.colors.textMuted}
            style={{
              borderWidth: 1,
              borderColor: theme.colors.border,
              borderRadius: 8,
              padding: 12,
              fontSize: 20,
              color: theme.colors.textPrimary,
              marginBottom: theme.spacing.md,
            }}
          />
          <Text
            style={{
              ...theme.typography.caption,
              color: theme.colors.textMuted,
              marginBottom: 6,
            }}
          >
            For how long?
          </Text>
          <View style={{ marginBottom: theme.spacing.md }}>
            {DURATIONS.map((d) => {
              const selected = d.key === duration;
              return (
                <Pressable
                  key={d.key}
                  onPress={() => setDuration(d.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    marginBottom: 8,
                    borderRadius: theme.radius.button,
                    borderWidth: 1,
                    borderColor: selected
                      ? theme.colors.primary
                      : theme.colors.border,
                    backgroundColor: selected
                      ? theme.colors.tintPrimary
                      : theme.colors.surface,
                  }}
                >
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={
                      selected ? theme.colors.primary : theme.colors.textMuted
                    }
                    style={{ marginRight: 10, marginTop: 1 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        ...theme.typography.body,
                        color: theme.colors.textPrimary,
                        fontWeight: '700',
                      }}
                    >
                      {labelForDuration(d.key)}
                    </Text>
                    <Text
                      style={{
                        ...theme.typography.caption,
                        color: theme.colors.textMuted,
                        lineHeight: 18,
                        marginTop: 2,
                      }}
                    >
                      {d.hint}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <TouchableOpacity
            onPress={() => onCommit(parsedAmount, duration)}
            accessibilityRole="button"
            accessibilityLabel="Commit spare cash toward debt"
            disabled={parsedAmount <= 0}
            style={{
              paddingVertical: 12,
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.button,
              backgroundColor:
                parsedAmount > 0
                  ? theme.colors.primary
                  : theme.colors.surfaceMuted,
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <Text
              style={{
                color:
                  parsedAmount > 0
                    ? theme.colors.onPrimary
                    : theme.colors.textMuted,
                fontWeight: '600',
                fontSize: 15,
              }}
            >
              {parsedAmount > 0
                ? `Commit £${parsedAmount}/mo · ${labelForDuration(duration)}`
                : 'Enter an amount to continue'}
            </Text>
          </TouchableOpacity>
          {currentAmount > 0 ? (
            <TouchableOpacity
              onPress={onPause}
              accessibilityRole="button"
              accessibilityLabel="Pause current spare-cash commitment"
              style={{
                paddingVertical: 12,
                paddingHorizontal: theme.spacing.md,
                borderRadius: theme.radius.button,
                borderWidth: 1,
                borderColor: theme.colors.border,
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <Text
                style={{
                  color: theme.colors.textPrimary,
                  fontWeight: '600',
                  fontSize: 15,
                }}
              >
                {`Pause (currently £${Math.round(currentAmount)}/mo)`}
              </Text>
            </TouchableOpacity>
          ) : isPaused &&
            onResume &&
            pausedOriginalAmount &&
            pausedOriginalAmount > 0 ? (
            <TouchableOpacity
              onPress={onResume}
              accessibilityRole="button"
              accessibilityLabel="Resume paused spare-cash commitment"
              style={{
                paddingVertical: 12,
                paddingHorizontal: theme.spacing.md,
                borderRadius: theme.radius.button,
                borderWidth: 1,
                borderColor: theme.colors.primary,
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <Text
                style={{
                  color: theme.colors.primary,
                  fontWeight: '700',
                  fontSize: 15,
                }}
              >
                {`Resume £${Math.round(pausedOriginalAmount)}/mo`}
              </Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={onClear}
            accessibilityRole="button"
            accessibilityLabel="Remove spare-cash commitment entirely"
            style={{ alignSelf: 'flex-start', paddingVertical: 8 }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.primary,
                fontWeight: '600',
              }}
            >
              Remove spare cash from my plan entirely
            </Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
};
