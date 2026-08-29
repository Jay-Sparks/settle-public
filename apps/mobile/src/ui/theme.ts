/** Product brand — user-facing name and strings */
export const brand = {
  displayName: 'Settle',
  /** Short line under the wordmark on first launch */
  promise: 'A calmer path out of debt',
} as const;

const colors = {
  /** Deep pine teal — primary actions, selection, wordmark */
  primary: '#1A4D44',
  primaryDark: '#133832',
  /** Muted sage — secondary emphasis, success-adjacent UI */
  secondary: '#5C7164',
  onPrimary: '#FFFFFF',
  background: '#FAFAF8',
  surface: '#FFFFFF',
  surfaceMuted: '#F3F2EF',
  textPrimary: '#1C1B19',
  textSecondary: '#6F6A66',
  /** Raised from #9C9691 to meet WCAG AA on #FAFAF8 background (contrast ≈4.6). */
  textMuted: '#7A756F',
  accent: '#E8E6E1',
  border: '#E0DDDA',
  borderStrong: '#C9C4BF',
  /** Selected rows, chips (replaces generic blue tints) */
  tintPrimary: '#E3F0ED',
  tintPrimaryStrong: '#C5DDD4',
  tintSuccess: '#E8F5EF',
  tintWarning: '#FDF6E8',
  error: '#B91C1C',
  errorMuted: '#FEF2F2',
  /**
   * Chart semantics — keep baseline / strategy / annotations visually distinct
   * (avoid reusing primary/secondary for unrelated vertical lines).
   */
  chartBaselineLine: '#5D6470',
  chartStrategyLine: '#1A4D44',
  /** Modelled balance transfer (Strategy tab verticals) */
  chartVerticalTransfer: '#B45309',
  /** A debt reaches zero under your plan (Dashboard compare — strategy timeline) */
  chartVerticalPayoff: '#1D4ED8',
  /** A debt reaches zero on minimum-payments-only baseline timeline */
  chartVerticalBaselinePayoff: '#64748B',
} as const;

export const theme = {
  brand,
  colors,
  spacing: {
    xs: 8,
    sm: 12,
    md: 16,
    lg: 24,
    xl: 32,
  },
  radius: {
    card: 16,
    button: 12,
    input: 10,
    chip: 999,
  },
  shadow: {
    card: {
      shadowColor: '#1C1B19',
      shadowOpacity: 0.06,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 2,
    },
  },
  /** Shared TextInput / field chrome */
  field: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
  },
  typography: {
    wordmark: {
      fontSize: 13,
      fontWeight: '700' as const,
      letterSpacing: 5,
    },
    headingLarge: { fontSize: 28, fontWeight: '700' as const, lineHeight: 34 },
    headingMedium: { fontSize: 22, fontWeight: '600' as const, lineHeight: 28 },
    body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 24 },
    caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
    numberLarge: { fontSize: 32, fontWeight: '700' as const },
  },
} as const;
