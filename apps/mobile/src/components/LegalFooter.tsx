import React from 'react';
import { Linking, Platform, Text, TouchableOpacity, View } from 'react-native';
import { theme } from '../ui/theme';
import { LEGAL_LINKS } from '../copy/productPositioning';

type Props = {
  /** Extra space above the footer — defaults to theme.spacing.lg. */
  spacingTop?: number;
};

/**
 * Centered Privacy · Terms footer used in the pre-auth onboarding flow
 * (Welcome, Debts List, Plan). Kept intentionally small and reusable so
 * every surface that captures user intent before account creation exposes
 * the same legal entry points. No new flow — just links.
 */
export const LegalFooter: React.FC<Props> = ({ spacingTop }) => {
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        flexWrap: 'wrap',
        marginTop: spacingTop ?? theme.spacing.lg,
      }}
    >
      {LEGAL_LINKS.map((item, idx) => (
        <React.Fragment key={item.url}>
          <TouchableOpacity
            onPress={() => {
              void Linking.openURL(item.url).catch(() => {
                /* ignore — user can visit manually */
              });
            }}
            accessibilityRole="link"
            accessibilityLabel={`${item.label} — opens website`}
            style={{ paddingVertical: 4, paddingHorizontal: 4 }}
          >
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textSecondary,
                fontWeight: '600',
                textDecorationLine:
                  Platform.OS === 'web' ? 'underline' : 'none',
              }}
            >
              {item.label}
            </Text>
          </TouchableOpacity>
          {idx < LEGAL_LINKS.length - 1 ? (
            <Text
              style={{
                ...theme.typography.caption,
                color: theme.colors.textMuted,
                marginHorizontal: 4,
              }}
            >
              ·
            </Text>
          ) : null}
        </React.Fragment>
      ))}
    </View>
  );
};
