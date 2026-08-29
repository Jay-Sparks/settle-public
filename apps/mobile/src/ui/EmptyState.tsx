import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from './theme';

/**
 * EmptyState — a single, consistent look for "nothing here yet" surfaces.
 *
 * Previously each tab rendered its own ad-hoc empty state (or none at all)
 * which the panel review described as "multiple barren rooms". This
 * component provides a calm, helpful default: icon, headline, body, and an
 * optional primary action. No animations, no illustrations, no pressure —
 * just a clear next move.
 */

type Props = {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  actionLabel?: string;
  onActionPress?: () => void;
  secondaryActionLabel?: string;
  onSecondaryActionPress?: () => void;
};

export const EmptyState: React.FC<Props> = ({
  icon = 'sparkles-outline',
  title,
  body,
  actionLabel,
  onActionPress,
  secondaryActionLabel,
  onSecondaryActionPress,
}) => {
  return (
    <View
      style={{
        padding: theme.spacing.lg,
        borderRadius: theme.radius.card,
        backgroundColor: theme.colors.surfaceMuted,
        borderWidth: 1,
        borderColor: theme.colors.border,
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          backgroundColor: theme.colors.tintPrimary,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: theme.spacing.sm,
        }}
      >
        <Ionicons name={icon} size={24} color={theme.colors.primary} />
      </View>
      <Text
        style={{
          fontSize: 17,
          fontWeight: '700',
          color: theme.colors.textPrimary,
          marginBottom: 6,
          textAlign: 'center',
        }}
      >
        {title}
      </Text>
      <Text
        style={{
          ...theme.typography.body,
          color: theme.colors.textSecondary,
          lineHeight: 22,
          textAlign: 'center',
          marginBottom: actionLabel ? theme.spacing.md : 0,
        }}
      >
        {body}
      </Text>
      {actionLabel && onActionPress ? (
        <TouchableOpacity
          onPress={onActionPress}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={{
            paddingVertical: 12,
            paddingHorizontal: 16,
            borderRadius: theme.radius.button,
            backgroundColor: theme.colors.primary,
          }}
        >
          <Text
            style={{
              color: theme.colors.onPrimary,
              fontWeight: '600',
              fontSize: 15,
            }}
          >
            {actionLabel}
          </Text>
        </TouchableOpacity>
      ) : null}
      {secondaryActionLabel && onSecondaryActionPress ? (
        <TouchableOpacity
          onPress={onSecondaryActionPress}
          accessibilityRole="button"
          accessibilityLabel={secondaryActionLabel}
          style={{
            marginTop: 8,
            paddingVertical: 10,
            paddingHorizontal: 14,
          }}
        >
          <Text
            style={{
              color: theme.colors.primary,
              fontWeight: '600',
              fontSize: 14,
            }}
          >
            {secondaryActionLabel}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};
