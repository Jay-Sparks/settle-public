import React, { useState } from 'react';
import { Modal, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from './theme';

/**
 * Plain-language definitions for financial terms the app uses. Keeping these
 * in one place makes it easy to audit language quality and keep tone
 * consistent across the app.
 *
 * Writing rules for definitions:
 *   - One short sentence. No jargon to explain the jargon.
 *   - Use "you" voice.
 *   - Never promise a specific outcome.
 */
export type TermKey =
  | 'apr'
  | 'minimumPayment'
  | 'interestSaved'
  | 'scenario'
  | 'confidence'
  | 'avalanche'
  | 'snowball'
  | 'balanceTransfer'
  | 'promoPeriod'
  | 'transferFee'
  | 'roundups'
  | 'extraPayment'
  | 'arrears';

export const TERM_DEFINITIONS: Record<TermKey, { title: string; body: string }> = {
  apr: {
    title: 'APR',
    body: 'The yearly interest rate a lender charges. On a credit card, roughly 1/12 of the APR is added each month to the balance you still owe.',
  },
  minimumPayment: {
    title: 'Minimum payment',
    body: 'The smallest amount the lender asks you to pay each month. Paying only the minimum keeps you in good standing but clears the debt slowly and costs more interest over time.',
  },
  interestSaved: {
    title: 'Interest saved',
    body: 'An estimate of how much less interest you’d pay if you stuck to a given plan, compared with paying only minimums. It’s a model number — not cash back.',
  },
  scenario: {
    title: 'Scenario',
    body: 'A possible path through your debt based on inputs you choose. Scenarios help you compare options — they’re not predictions.',
  },
  confidence: {
    title: 'Confidence',
    body: 'How much the model expects the result to change if your numbers shift slightly. "Higher" means the outcome is less sensitive to small changes; "lower" means small changes matter more.',
  },
  avalanche: {
    title: 'Highest-APR first (avalanche)',
    body: 'Put any extra money toward the debt with the highest APR first. Usually saves the most interest over time.',
  },
  snowball: {
    title: 'Smallest-balance first (snowball)',
    body: 'Put any extra money toward the smallest balance first. Clears individual debts faster, which some people find more motivating.',
  },
  balanceTransfer: {
    title: '0% balance transfer',
    body: 'Moving a credit card balance to a new card with a 0% introductory rate for a limited time. A transfer fee (typically 2.9%–5%) usually applies, and the 0% only lasts for the promotional period.',
  },
  promoPeriod: {
    title: 'Promo period',
    body: 'The time (often 12–24 months) during which a 0% rate applies. After it ends, the card’s standard rate resumes on any remaining balance.',
  },
  transferFee: {
    title: 'Transfer fee',
    body: 'A one-off fee the new card charges when you move a balance onto it, usually 2.9%–5% of the amount transferred. It’s added to your new balance.',
  },
  roundups: {
    title: 'Roundups',
    body: 'Spare change rounded up from your everyday spending (e.g. £2.60 → £3), which you can choose to apply toward your debt.',
  },
  extraPayment: {
    title: 'Extra payment',
    body: 'Any amount you pay on top of the minimum. Extra payments shorten a debt and reduce total interest.',
  },
  arrears: {
    title: 'In arrears',
    body: 'You’ve missed one or more scheduled payments on a debt. If this applies to you, please consider free debt advice before taking on any new credit.',
  },
};

type Props = {
  term: TermKey;
  /** If provided, shown as the tappable text; otherwise a small info icon is shown. */
  label?: string;
  /** Optional inline colour override (defaults to muted). */
  color?: string;
};

export const TermTooltip: React.FC<Props> = ({ term, label, color }) => {
  const [open, setOpen] = useState(false);
  const def = TERM_DEFINITIONS[term];

  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`What does ${def.title} mean?`}
        hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        {label ? (
          <Text
            style={{
              ...theme.typography.caption,
              color: color ?? theme.colors.primary,
              fontWeight: '600',
              textDecorationLine: 'underline',
            }}
          >
            {label}
          </Text>
        ) : (
          <Ionicons
            name="help-circle-outline"
            size={16}
            color={color ?? theme.colors.textMuted}
          />
        )}
      </TouchableOpacity>

      <Modal
        transparent
        animationType="fade"
        visible={open}
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          onPress={() => setOpen(false)}
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.35)',
            justifyContent: 'center',
            paddingHorizontal: theme.spacing.md,
          }}
        >
          <Pressable
            onPress={() => {
              /* swallow taps inside card so it doesn't close */
            }}
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.card,
              padding: theme.spacing.md,
              ...theme.shadow.card,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginBottom: theme.spacing.xs,
              }}
            >
              <Ionicons
                name="information-circle-outline"
                size={20}
                color={theme.colors.primary}
                style={{ marginRight: 6 }}
              />
              <Text
                style={{
                  fontSize: 18,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                }}
              >
                {def.title}
              </Text>
            </View>
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textSecondary,
                lineHeight: 22,
              }}
            >
              {def.body}
            </Text>
            <TouchableOpacity
              onPress={() => setOpen(false)}
              style={{
                alignSelf: 'flex-end',
                marginTop: theme.spacing.sm,
              }}
              accessibilityRole="button"
            >
              <Text
                style={{
                  color: theme.colors.primary,
                  fontWeight: '600',
                }}
              >
                Got it
              </Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
};
