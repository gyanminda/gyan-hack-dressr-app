import { TextStyle } from 'react-native';

type Scale =
  | 'display'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bodyLarge'
  | 'body'
  | 'caption'
  | 'small'
  | 'tiny';

export const typography: Record<Scale, TextStyle> = {
  display: { fontSize: 32, fontWeight: '500', lineHeight: 40 },
  h1: { fontSize: 24, fontWeight: '500', lineHeight: 30 },
  h2: { fontSize: 18, fontWeight: '500', lineHeight: 24 },
  h3: { fontSize: 16, fontWeight: '500', lineHeight: 22 },
  bodyLarge: { fontSize: 14, fontWeight: '400', lineHeight: 20 },
  body: { fontSize: 13, fontWeight: '400', lineHeight: 18 },
  caption: { fontSize: 12, fontWeight: '400', lineHeight: 16 },
  small: { fontSize: 11, fontWeight: '400', lineHeight: 14 },
  tiny: { fontSize: 10, fontWeight: '400', lineHeight: 12 },
};
