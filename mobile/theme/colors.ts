export const colors = {
  primary: '#185FA5',
  primaryLight: '#E6F1FB',
  primaryMid: '#B5D4F4',
  primaryDark: '#0C447C',
  primaryDeep: '#042C53',

  white: '#FFFFFF',
  offWhite: '#FAFAFA',
  // Cool grey with the faintest blue undertone — neutral, modern
  // feel that pairs cleanly with the Dressr blue accent. Replaces a
  // warmer beige that made the feed read as dated.
  grayLight: '#EEF1F5',
  grayMid: '#D8DCE3',
  grayDark: '#7A7F88',

  textPrimary: '#1A1A1A',
  textSecondary: '#666666',
  textTertiary: '#999999',

  success: '#0F6E56',
  error: '#A32D2D',
  warning: '#BA7517',

  pink: '#F4C0D1',
  amber: '#FAC775',
  teal: '#9FE1CB',
  purple: '#CECBF6',
  coral: '#F5C4B3',
  green: '#C0DD97',

  borderDefault: '#E5E5E5',
  borderAccent: '#B5D4F4',
} as const;

export type ColorToken = keyof typeof colors;
