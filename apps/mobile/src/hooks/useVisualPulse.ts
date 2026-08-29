import { useEffect, useRef } from 'react';
import { Animated } from 'react-native';

/**
 * Returns an Animated.Value for opacity; bumps when `pulseKey` increases (skip 0).
 */
export function useVisualPulse(pulseKey: number): Animated.Value {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (pulseKey <= 0) return;
    opacity.setValue(1);
    Animated.sequence([
      Animated.timing(opacity, {
        toValue: 0.94,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [pulseKey, opacity]);

  return opacity;
}
