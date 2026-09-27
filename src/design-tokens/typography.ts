import { StyleSheet } from 'react-native';
import { Colors } from './colors';

// Font family names (must match postscript names from the TTF files)
const serif = 'DMSerifDisplay-Regular';
const sans = 'DMSans-Regular';
const sansMedium = 'DMSans-Medium';
const sansBold = 'DMSans-Bold';

export const Fonts = {
  serif,
  sans,
  sansMedium,
  sansBold,
} as const;

// Typography scale (matching Font.Ritual.* from SimpleRitualsDesignSystem)
export const Typography = StyleSheet.create({
  // Display (DM Serif Display)
  display: {
    fontFamily: serif,
    fontSize: 38,
    lineHeight: 42,
    letterSpacing: -0.4,
    color: '#1A1A1A',
  },
  largeTitle: {
    fontFamily: serif,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.3,
    color: '#1A1A1A',
  },
  title: {
    fontFamily: serif,
    fontSize: 28,
    lineHeight: 32,
    color: '#1A1A1A',
  },
  title2: {
    fontFamily: serif,
    fontSize: 22,
    lineHeight: 26,
    color: '#1A1A1A',
  },
  title3Serif: {
    fontFamily: serif,
    fontSize: 18,
    lineHeight: 22,
    color: '#4A7A4E',
  },
  count: {
    fontFamily: serif,
    fontSize: 30,
    lineHeight: 34,
    fontVariant: ['tabular-nums'] as any,
    color: '#4A7A4E',
  },
  denominator: {
    fontFamily: serif,
    fontSize: 14,
    lineHeight: 18,
    color: 'rgba(74,122,78,0.35)',
    fontVariant: ['tabular-nums'] as any,
  },
  heroNumber: {
    fontFamily: serif,
    fontSize: 96,
    lineHeight: 100,
    color: '#4A7A4E',
    fontVariant: ['tabular-nums'] as any,
  },

  // Body (DM Sans)
  headline: {
    fontFamily: sansBold,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600' as any,
    color: '#1A1A1A',
  },
  body: {
    fontFamily: sans,
    fontSize: 17,
    lineHeight: 24,
    color: '#1A1A1A',
  },
  bodyMedium: {
    fontFamily: sansMedium,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '500' as any,
    color: '#1A1A1A',
  },
  callout: {
    fontFamily: sans,
    fontSize: 16,
    lineHeight: 21,
    color: '#1A1A1A',
  },
  subheadline: {
    fontFamily: sansMedium,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500' as any,
    color: Colors.textSecondary,
    fontStyle: 'italic' as any,
  },
  footnote: {
    fontFamily: sans,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.textMuted,
  },
  caption: {
    fontFamily: sans,
    fontSize: 12,
    lineHeight: 16,
    color: Colors.textMuted,
  },
  captionBold: {
    fontFamily: sansBold,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700' as any,
    color: Colors.textMuted,
  },
  tabBarLabel: {
    fontFamily: sansBold,
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700' as any,
    letterSpacing: 0.3,
    textTransform: 'uppercase' as any,
  },
  sectionEyebrow: {
    fontFamily: sansBold,
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: '700' as any,
    letterSpacing: 2.1,
    color: Colors.textMuted,
    textTransform: 'uppercase' as any,
  },

  // Feed row fonts
  ritualRowTitle: {
    fontFamily: sansMedium,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500' as any,
    letterSpacing: -0.08,
  },
  ritualRowSubtitle: {
    fontFamily: sans,
    fontSize: 12.5,
    lineHeight: 16,
    fontStyle: 'italic' as any,
    color: Colors.textMuted,
  },
  ritualRowTime: {
    fontFamily: sansBold,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600' as any,
    letterSpacing: 0.3,
    color: Colors.textMuted,
    fontVariant: ['tabular-nums'] as any,
  },
});
