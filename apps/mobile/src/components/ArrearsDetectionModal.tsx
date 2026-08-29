import React from 'react';
import { Modal, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CandidateDebt } from '@debtwise/core';
import { theme } from '../ui/theme';
import { DebtHelpSignpost } from './DebtHelpSignpost';

/**
 * ArrearsDetectionModal — soft passive-signal prompt.
 *
 * Rendered only when `passiveArrearsDetection.detectPassiveArrearsSignal`
 * returns `shouldPrompt=true` AND the user hasn't dismissed it this month.
 *
 * Tone is deliberately non-accusatory. The modal never forces arrears state
 * on the user — it offers three responses:
 *
 *   - "Yes — mark debt as behind"  → caller flips `isInArrears=true` for the
 *                                    chosen debt (if specified) or all debts.
 *   - "No, it's fine"              → dismisses for this month.
 *   - "Not sure — show me help"    → dismisses AND directs to DebtHelpSignpost.
 *
 * A prompt that is too eager is worse than no prompt, so we bias strongly
 * toward "No, it's fine" being the easy default.
 */

type Props = {
  visible: boolean;
  debts: CandidateDebt[];
  onSelectDebt: (debtId: string) => void;
  onConfirmAll: () => void;
  onDismiss: () => void;
};

export const ArrearsDetectionModal: React.FC<Props> = ({
  visible,
  debts,
  onSelectDebt,
  onConfirmAll,
  onDismiss,
}) => {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <Pressable
        onPress={onDismiss}
        accessibilityLabel="Dismiss"
        style={{
          flex: 1,
          padding: theme.spacing.md,
          backgroundColor: 'rgba(0,0,0,0.45)',
          justifyContent: 'center',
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
              marginBottom: 8,
            }}
          >
            <Ionicons
              name="heart-outline"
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
              Checking in
            </Text>
          </View>
          <Text
            style={{
              fontSize: 18,
              fontWeight: '700',
              color: theme.colors.textPrimary,
              marginBottom: 6,
            }}
          >
            Have you missed a payment this month?
          </Text>
          <Text
            style={{
              ...theme.typography.body,
              color: theme.colors.textSecondary,
              lineHeight: 22,
              marginBottom: theme.spacing.md,
            }}
          >
            We noticed less payment activity than usual on your linked
            account. This could be a timing thing — or you may be under real
            pressure. Either way, we’d rather ask than miss it.
          </Text>
          {debts.length > 1 ? (
            <View style={{ marginBottom: theme.spacing.sm }}>
              <Text
                style={{
                  ...theme.typography.caption,
                  color: theme.colors.textMuted,
                  marginBottom: 6,
                }}
              >
                Tap the debt you’re behind on:
              </Text>
              {debts.map((d) => (
                <TouchableOpacity
                  key={d.id}
                  onPress={() => onSelectDebt(d.id)}
                  accessibilityRole="button"
                  style={{
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    borderRadius: theme.radius.button,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    marginBottom: 6,
                  }}
                >
                  <Text
                    style={{
                      ...theme.typography.body,
                      color: theme.colors.textPrimary,
                      fontWeight: '600',
                    }}
                  >
                    {d.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          <TouchableOpacity
            onPress={
              debts.length === 1 ? () => onSelectDebt(debts[0].id) : onConfirmAll
            }
            accessibilityRole="button"
            accessibilityLabel="Yes, I'm behind on a payment"
            style={{
              paddingVertical: 12,
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.button,
              backgroundColor: theme.colors.primary,
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <Text
              style={{
                color: theme.colors.onPrimary,
                fontWeight: '600',
                fontSize: 15,
              }}
            >
              {debts.length === 1
                ? `Yes, I'm behind on ${debts[0].name}`
                : "Yes, I'm behind on one of them"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onDismiss}
            accessibilityRole="button"
            accessibilityLabel="No, everything's fine"
            style={{
              paddingVertical: 12,
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.button,
              borderWidth: 1,
              borderColor: theme.colors.border,
              alignItems: 'center',
              marginBottom: theme.spacing.sm,
            }}
          >
            <Text
              style={{
                color: theme.colors.textPrimary,
                fontWeight: '600',
                fontSize: 15,
              }}
            >
              No, everything’s fine
            </Text>
          </TouchableOpacity>
          <DebtHelpSignpost contextNote="If you’re not sure, these free UK charities can talk you through it at no cost." />
        </Pressable>
      </Pressable>
    </Modal>
  );
};
