import { useEffect, useRef } from 'react';
import { Animated, Easing, View, Text, StyleSheet } from 'react-native';
import { colors } from '@/theme/colors';

type Props = { size?: number };

/**
 * 80 px spinner with a primary-tinted ring and a Dressr "D" at the
 * centre. Uses React Native's built-in Animated API (no worklets /
 * Reanimated) so it runs in every Expo bundling mode without extra
 * babel plugin configuration.
 */
export function LoadingSpinner({ size = 80 }: Props) {
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(rotate, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [rotate]);

  const spin = rotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const innerSize = Math.round(size * 0.6);
  const letterSize = Math.round(innerSize * 0.5);

  return (
    <View style={[styles.wrapper, { width: size, height: size }]}>
      <Animated.View
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            transform: [{ rotate: spin }],
          },
        ]}
      />
      <View
        style={[
          styles.inner,
          {
            width: innerSize,
            height: innerSize,
            borderRadius: Math.round(innerSize * 0.28),
          },
        ]}
      >
        <Text style={[styles.letter, { fontSize: letterSize }]}>D</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: colors.primaryLight,
    borderTopColor: colors.primary,
  },
  inner: {
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: {
    color: colors.white,
    fontWeight: '500',
  },
});
