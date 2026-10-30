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
  charcoalMuted: '#615F5D',
  amber: '#D4A853',
  terracotta: '#C4704B',

  // Semantic
  background: '#EFEAE2',
  surface: '#FAF7F2',
  textPrimary: '#1A1A1A',
  textSecondary: '#615F5D',
  textMuted: '#676563',
  textTertiary: '#52514F',
  accent: '#4A7A4E',
  accentText: '#376340',
  // The unchecked check ring. A control's boundary needs 3:1 (WCAG 1.4.11); this clears it on
  // surface, background and white.
  checkRing: '#7D7A77',
  // The settings switch's off track, the same boundary as checkRing: 4.27:1 on the white
  // settings card, and the white thumb is 4.27:1 on it.
  switchTrackOff: '#7D7A77',
  switchThumb: '#FFFFFF',
  success: '#4A7A4E',
  // A destructive control the person taps on purpose, not a passive status tone.
  // Was a hardcoded literal in the ritual editor's delete button before it
  // became a token.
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
