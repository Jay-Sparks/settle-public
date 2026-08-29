import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from './theme';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /**
   * Screens inside the bottom tab navigator: omit bottom inset so content
   * isn’t double-padded above the tab bar + home indicator.
   */
  tabScreen?: boolean;
};

/**
 * System safe areas + horizontal gutter (`theme.spacing.lg`).
 * Tab screens should not add another `paddingHorizontal` on ScrollView
 * content — that stacks with this inset and squeezes content on narrow phones.
 */
export function ScreenSafeArea({ children, style, tabScreen }: Props) {
  const edges = tabScreen
    ? (['top', 'left', 'right'] as const)
    : (['top', 'left', 'right', 'bottom'] as const);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: theme.colors.background }}
      edges={edges}
    >
      <View
        style={[
          {
            flex: 1,
            paddingHorizontal: theme.spacing.lg,
          },
          style,
        ]}
      >
        {children}
      </View>
    </SafeAreaView>
  );
}
