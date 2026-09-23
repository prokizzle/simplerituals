// SimpleRituals v2 — Color tokens (mirrors design handoff)
// Sage/forest primary palette, cream background, iOS-semantic dark mode fallbacks

export const Colors = {
  // Brand colors
  sage: '#4A7A4E',
  accentSoft: '#E8EFE4',
  forest: '#1F3320',
  cream: '#FAF7F2',
  backgroundBase: '#EFEAE2',

  // Named
  charcoal: '#1A1A1A',
  charcoalMuted: 'rgba(30,30,30,0.55)',
  amber: '#D4A853',
  terracotta: '#C4704B',

  // Semantic
  background: '#EFEAE2',
  surface: '#FAF7F2',
  textPrimary: '#1A1A1A',
  textSecondary: 'rgba(30,30,30,0.55)',
  textMuted: 'rgba(30,30,30,0.45)',
  textTertiary: 'rgba(30,30,30,0.6)',
  textInkLight: 'rgba(30,30,30,0.5)',
  accent: '#4A7A4E',
  accentText: '#376340',
  success: '#4A7A4E',
  error: '#C47070',
  // Deeper than `error`: this is a control the person taps on purpose, not a
  // failure state being reported to them. Was a hardcoded literal in the ritual
  // editor's delete button before it became a token.
  destructive: '#A33A32',
  warning: '#D4A853',
  white: '#FFFFFF',
  transparent: 'transparent',

  // Hairlines / borders
  hairline: 'rgba(30,30,30,0.06)',
  hairlineSolid: 'rgba(30,30,30,0.08)',
  divider: 'rgba(30,30,30,0.06)',

  // Time-of-day gradients (matching design handoff SR2_TIMES)
  timeGradients: {
    morning: {
      top: '#F5EAD8',
      mid: '#F1DFC0',
      bot: '#F7F3EF',
    },
    afternoon: {
      top: '#F7F0E0',
      mid: '#F4EAD4',
      bot: '#F7F3EF',
    },
    evening: {
      top: '#E8DCC7',
      mid: '#DCC8A9',
      bot: '#F0E8DC',
    },
  },

  // Tab bar glass
  tabBarGlass: 'rgba(255,253,250,0.72)',
  tabBarBorder: 'rgba(30,30,30,0.06)',

  // Warm shadow
  warmShadow: 'rgba(30,30,30,0.08)',
} as const;

export type { TimeOfDay } from '../data/rituals';
