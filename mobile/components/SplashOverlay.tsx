import { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing } from 'react-native';
import { Logo } from './Logo';
import { colors } from '@/theme/colors';

type Props = {
  /** When true, the overlay fades out over ~350 ms and then unmounts. */
  ready: boolean;
  onFinished?: () => void;
};

/**
 * In-app splash that renders above the root layout until the auth /
 * consent probe resolves. Shows the logo on a primary-blue field so
 * the hand-off from the native splash (same bg colour, PNG icon) is
 * visually continuous — the user shouldn't notice a seam.
 */
export function SplashOverlay({ ready, onFinished }: Props) {
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(0.92)).current;
  const hiddenRef = useRef(false);

  // Subtle entrance pulse — the logo settles in rather than popping.
  useEffect(() => {
    Animated.timing(scale, {
      toValue: 1,
      duration: 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [scale]);

  useEffect(() => {
    if (!ready || hiddenRef.current) return;
    hiddenRef.current = true;
    Animated.timing(opacity, {
      toValue: 0,
      duration: 350,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(() => onFinished?.());
  }, [ready, opacity, onFinished]);

  return (
    <Animated.View
      pointerEvents={ready ? 'none' : 'auto'}
      style={[styles.fill, { opacity }]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Logo size={96} variant="glyph" color={colors.white} />
      </Animated.View>
      <Text style={styles.wordmark}>Dressr</Text>
      <Text style={styles.tagline}>Dress for every moment</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  wordmark: {
    fontSize: 30,
    fontWeight: '600',
    color: colors.white,
    letterSpacing: -0.4,
    marginTop: 12,
  },
  tagline: {
    fontSize: 12,
    color: colors.primaryMid,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
});
