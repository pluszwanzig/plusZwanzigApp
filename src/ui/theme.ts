/**
 * Design tokens per docs/design (light mode). Dark mode will later only extend this file.
 * Yellow text only ever appears on blue, never on light backgrounds.
 */
export const colors = {
  board: '#173A8F',
  boardPressed: '#0F2A6B',
  onBoard: '#FFFFFF',
  onBoardSecondary: '#DCE6FF',
  delay: '#FFD22E',
  delaySurface: '#FFF4C2',
  delayBorder: '#E0A800',
  background: '#EEF2F9',
  card: '#FFFFFF',
  cardBorder: '#D5DDEC',
  text: '#0E1A33',
  textSecondary: '#3A4868',
  textTertiary: '#4A5878',
  usable: '#1B6B43',
  warning: '#8A4B00',
  danger: '#A3271C',
  /** Background of a pressed text button or row (ripple colour on Android). */
  pressed: '#DCE4F3',
  dangerPressed: '#F6DEDB',
  controlBackground: '#F7F9FC',
  /** Features that are not available yet (e.g. the search tab). */
  disabled: '#A3ACBE',
} as const;

export const fonts = {
  sans: 'IBM Plex Sans',
  mono: 'IBM Plex Mono',
} as const;

export const weights = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

export const fontSizes = {
  title: 27,
  cardTitle: 16.5,
  body: 14.5,
  small: 13,
  label: 14,
} as const;

/** Section labels: 14 pt, bold, uppercase, letter-spaced. */
export const labelLetterSpacing = 1.2;

export const radii = {
  card: 12,
  button: 24,
} as const;

export const sizes = {
  cardBorder: 1.5,
  buttonMinHeight: 48,
  touchMin: 44,
  gutter: 16,
} as const;
