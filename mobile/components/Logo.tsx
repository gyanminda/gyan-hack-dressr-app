import { View, Text, StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from '@/theme/colors';

type LogoProps = {
  /** Glyph height in dp. Width scales with the design aspect. */
  size?: number;
  /**
   * `badge` — rounded-square primary-blue tile with a white mark
   *            inside. Use for the app icon, splash, and anywhere the
   *            logo stands alone on a light surface.
   * `glyph` — just the hanger+sparkle mark in `color`, transparent
   *            background. Use beside the wordmark in the header.
   */
  variant?: 'badge' | 'glyph';
  /** Override glyph color for the `glyph` variant. */
  color?: string;
  /** Render the "Dressr" wordmark beside the glyph. */
  withWordmark?: boolean;
  /** Wordmark text color — independent of glyph color. */
  wordmarkColor?: string;
};

/**
 * Dressr mark: a bold coat-hanger whose hook is replaced by a four-
 * point AI sparkle, with a smaller accent sparkle off the shoulder
 * that reinforces the "generated / styled" story.
 *
 * Two variants keep the design system tidy:
 *   - `badge` ships as a white mark on a primary-blue rounded square
 *     (matches how iOS/Android render app icons — no transparent PNG
 *     guessing), with a subtle gradient so the tile doesn't read flat
 *     at poster sizes.
 *   - `glyph` is the same mark alone, inheriting the theme colour.
 */
export function Logo({
  size = 32,
  variant = 'glyph',
  color = colors.primary,
  withWordmark = false,
  wordmarkColor = colors.primary,
}: LogoProps) {
  const mark = <Mark fill={variant === 'badge' ? colors.white : color} />;

  const art =
    variant === 'badge' ? (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.primary} />
            <Stop offset="1" stopColor={colors.primaryDark} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="64" height="64" rx="14" fill="url(#bg)" />
        {mark}
      </Svg>
    ) : (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        {mark}
      </Svg>
    );

  if (!withWordmark) return art;

  return (
    <View style={styles.row}>
      {art}
      <Text style={[styles.wordmark, { color: wordmarkColor }]}>Dressr</Text>
    </View>
  );
}

function Mark({ fill }: { fill: string }) {
  return (
    <>
      {/* Hanger cross-bar — thick rounded pill so the silhouette
          reads confidently at 16 px. Slightly rising ends echo a
          garment drape rather than a hardware hanger. */}
      <Path
        d="M 11 44
           Q 32 38 53 44
           L 53 48
           Q 32 42 11 48
           Z"
        fill={fill}
      />
      {/* Two shoulder struts — tapered from the bar up to the apex so
          the hanger looks sculpted, not wireframe. */}
      <Path
        d="M 14 44
           L 32 26
           L 32 30
           L 18 46
           Z"
        fill={fill}
      />
      <Path
        d="M 50 44
           L 32 26
           L 32 30
           L 46 46
           Z"
        fill={fill}
      />
      {/* Primary sparkle — replaces the hanger hook entirely. 4-point
          pinched-waist diamond, drawn large so it functions as the
          focal crown of the mark. */}
      <Path
        d="M 32 4
           L 35 18
           L 49 21
           L 35 24
           L 32 38
           L 29 24
           L 15 21
           L 29 18
           Z"
        fill={fill}
      />
      {/* Secondary sparkle — tiny accent at upper-right reinforcing
          the AI / generated-styling narrative without adding noise
          at small sizes. */}
      <Path
        d="M 50 8
           L 51.5 12
           L 55 13.5
           L 51.5 15
           L 50 19
           L 48.5 15
           L 45 13.5
           L 48.5 12
           Z"
        fill={fill}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wordmark: {
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
});
