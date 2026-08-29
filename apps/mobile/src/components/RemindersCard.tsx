import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { theme } from '../ui/theme';
import type { DueReminder, ReminderKind } from '../utils/reminders';

type Props = {
  /**
   * When undefined, the card is in "opt-in" mode — ask the user to enable
   * reminders. When an empty array, the card renders nothing. Otherwise,
   * the highest-priority due reminder is shown.
   */
  dueReminders: DueReminder[] | undefined;
  /** True once the user has opted in. Drives the opt-in vs "due reminder" UI. */
  remindersEnabled: boolean;
  onEnableReminders: () => void;
  onDismissOptIn: () => void;
  onSnooze: (kind: ReminderKind) => void;
  onDismissReminder: (kind: ReminderKind) => void;
  /** Optional CTA handler (e.g. navigate to Roundups on a roundup_expiry). */
  onCta?: (kind: ReminderKind) => void;
};

function ctaLabelFor(kind: ReminderKind): string | null {
  switch (kind) {
    case 'roundup_expiry':
      return 'Review round-ups';
    case 'promo_end':
      return 'Open Smart Refinance';
    case 'spare_cash_review':
      return 'Review commitment';
    case 'weekly_check_in':
      return 'See progress';
    case 'arrears_check_in':
      return 'Update status';
    case 'day7_check_in':
      return 'Open dashboard';
    case 'day14_roundup_review':
      return 'Review round-ups';
    case 'day21_first_progress':
      return 'See progress';
  }
}

/**
 * Dashboard-level "reminders" surface. Uses in-app cards only today — no
 * native push yet — but is the single visible entry point for the reminder
 * system so when expo-notifications is later wired in the UX doesn't change.
 *
 * Product intent:
 *   - Give the user a single, steady, opt-in nudge channel (weekly check-in,
 *     roundup-expiry, promo-end, spare-cash review).
 *   - Always offer snooze, so fatigue is in the user's control rather than
 *     silently accumulating on the dashboard.
 */
export const RemindersCard: React.FC<Props> = ({
  dueReminders,
  remindersEnabled,
  onEnableReminders,
  onDismissOptIn,
  onSnooze,
  onDismissReminder,
  onCta,
}) => {
  if (!remindersEnabled && dueReminders === undefined) {
    return null;
  }

  if (!remindersEnabled) {
    return (
      <View
        accessibilityRole="summary"
        style={{
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.card,
          padding: theme.spacing.md,
          borderWidth: 1,
          borderColor: theme.colors.border,
          marginBottom: theme.spacing.md,
        }}
      >
        <Text
          style={{
            ...theme.typography.headingMedium,
            color: theme.colors.textPrimary,
            marginBottom: 4,
          }}
        >
          Remind me in the app
        </Text>
        <Text
          style={{
            ...theme.typography.body,
            color: theme.colors.textSecondary,
            marginBottom: theme.spacing.md,
          }}
        >
          We can show a quick in-app reminder for weekly check-ins, round-ups
          about to expire, and when a promo period is ending. No push
          permissions, no background tracking — just a card on this screen.
        </Text>
        <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
          <TouchableOpacity
            onPress={onEnableReminders}
            accessibilityRole="button"
            accessibilityLabel="Turn on in-app reminders"
            style={{
              flex: 1,
              paddingVertical: 12,
              borderRadius: theme.radius.button,
              backgroundColor: theme.colors.primary,
              alignItems: 'center',
            }}
          >
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.surface,
                fontWeight: '700',
              }}
            >
              Turn on
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onDismissOptIn}
            accessibilityRole="button"
            accessibilityLabel="Not now"
            style={{
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderRadius: theme.radius.button,
              backgroundColor: theme.colors.surfaceMuted,
            }}
          >
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.textPrimary,
                fontWeight: '600',
              }}
            >
              Not now
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const top = dueReminders && dueReminders.length > 0 ? dueReminders[0] : null;
  if (!top) return null;

  const ctaLabel = ctaLabelFor(top.kind);

  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel={`Reminder: ${top.title}`}
      style={{
        backgroundColor: theme.colors.surface,
        borderRadius: theme.radius.card,
        padding: theme.spacing.md,
        borderWidth: 1,
        borderColor: theme.colors.border,
        marginBottom: theme.spacing.md,
      }}
    >
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textSecondary,
          fontWeight: '700',
          textTransform: 'uppercase',
          letterSpacing: 0.4,
          marginBottom: 4,
        }}
      >
        Reminder
      </Text>
      <Text
        style={{
          ...theme.typography.headingMedium,
          color: theme.colors.textPrimary,
          marginBottom: 4,
        }}
      >
        {top.title}
      </Text>
      <Text
        style={{
          ...theme.typography.body,
          color: theme.colors.textSecondary,
          marginBottom: theme.spacing.md,
        }}
      >
        {top.body}
      </Text>
      <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
        {ctaLabel && onCta ? (
          <TouchableOpacity
            onPress={() => onCta(top.kind)}
            accessibilityRole="button"
            accessibilityLabel={ctaLabel}
            style={{
              flex: 1,
              paddingVertical: 12,
              borderRadius: theme.radius.button,
              backgroundColor: theme.colors.primary,
              alignItems: 'center',
            }}
          >
            <Text
              style={{
                ...theme.typography.body,
                color: theme.colors.surface,
                fontWeight: '700',
              }}
            >
              {ctaLabel}
            </Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          onPress={() => onSnooze(top.kind)}
          accessibilityRole="button"
          accessibilityLabel="Snooze for 30 days"
          style={{
            paddingVertical: 12,
            paddingHorizontal: 14,
            borderRadius: theme.radius.button,
            backgroundColor: theme.colors.surfaceMuted,
          }}
        >
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textPrimary,
              fontWeight: '600',
            }}
          >
            Snooze 30d
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onDismissReminder(top.kind)}
          accessibilityRole="button"
          accessibilityLabel="Dismiss reminder"
          style={{
            paddingVertical: 12,
            paddingHorizontal: 14,
            borderRadius: theme.radius.button,
            backgroundColor: theme.colors.surfaceMuted,
          }}
        >
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textPrimary,
              fontWeight: '600',
            }}
          >
            Dismiss
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};
