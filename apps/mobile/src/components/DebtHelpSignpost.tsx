import React from 'react';
import { Linking, Platform, Text, TouchableOpacity, View } from 'react-native';
import { theme } from '../ui/theme';
import { DEBT_HELP_INTRO, DEBT_HELP_LINKS } from '../copy/productPositioning';

type Props = {
  /** Optional context line above the links, e.g. describing why we’re showing this. */
  contextNote?: string;
  /** Compact layout for use inside cards. */
  compact?: boolean;
};

/**
 * Short card that signposts UK free, impartial debt advice. Used on any
 * surface that flags risk, stress-case outcomes, or encourages borrowing.
 */
export const DebtHelpSignpost: React.FC<Props> = ({ contextNote, compact }) => {
  const pad = compact ? theme.spacing.sm : theme.spacing.md;
  return (
    <View
      accessible
      accessibilityRole="summary"
      accessibilityLabel="Free UK debt help signposting"
      style={{
        backgroundColor: theme.colors.surfaceMuted,
        borderRadius: theme.radius.card,
        padding: pad,
        borderWidth: 1,
        borderColor: theme.colors.border,
      }}
    >
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textPrimary,
          fontWeight: '700',
          marginBottom: 4,
          lineHeight: 20,
        }}
      >
        {DEBT_HELP_INTRO}
      </Text>
      {contextNote ? (
        <Text
          style={{
            ...theme.typography.caption,
            color: theme.colors.textSecondary,
            lineHeight: 20,
            marginBottom: theme.spacing.xs,
          }}
        >
          {contextNote}
        </Text>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          marginTop: 4,
        }}
      >
        {DEBT_HELP_LINKS.map((item, idx) => (
          <TouchableOpacity
            key={item.url}
            onPress={() => {
              void Linking.openURL(item.url).catch(() => {
                /* ignore — user can visit manually */
              });
            }}
            accessibilityRole="link"
            accessibilityLabel={`${item.label} — opens website`}
            style={{
              marginRight: theme.spacing.sm,
              marginBottom: 4,
              paddingVertical: 2,
            }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.primary,
                fontWeight: '600',
                textDecorationLine: Platform.OS === 'web' ? 'underline' : 'none',
              }}
            >
              {item.label}
              {idx < DEBT_HELP_LINKS.length - 1 ? '' : ''}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text
        style={{
          ...theme.typography.caption,
          color: theme.colors.textMuted,
          lineHeight: 18,
          marginTop: 6,
        }}
      >
        These services don’t charge you and won’t affect your credit file.
      </Text>
    </View>
  );
};
