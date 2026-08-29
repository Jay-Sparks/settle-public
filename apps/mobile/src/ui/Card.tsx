import React from 'react';
import { View, type ViewProps } from 'react-native';
import { theme } from './theme';

type Props = ViewProps & {
  children: React.ReactNode;
};

export const Card: React.FC<Props> = ({ children, style, ...rest }) => {
  return (
    <View
      style={[
        {
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.card,
          padding: theme.spacing.md,
          borderWidth: 1,
          borderColor: theme.colors.border,
          ...theme.shadow.card,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
};

