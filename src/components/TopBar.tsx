import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { HitTarget, Radius } from '../design-tokens/spacing';
import { CHROME_MAX_FONT_SCALE, Typography } from '../design-tokens/typography';
import { TimeOfDay } from '../data/rituals';
import { isWindowUnlocked } from '../config/windowAccess';
import { Feather } from '@expo/vector-icons';
import { Elevation, Glow } from '../design-tokens/elevation';

interface TopBarProps {
  timeSegment: TimeOfDay;
  onSegmentChange: (segment: TimeOfDay) => void;
  onCalendar: () => void;
  // When provided (single-page mode), the upper-left button becomes Settings
  // instead of the calendar — the calendar moves into the Settings screen.
  onSettings?: () => void;
  onAdd: () => void;
  isPro: boolean;
  rcConfigured: boolean;
}

const segments: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

export function TopBar({
  timeSegment,
  onSegmentChange,
  onCalendar,
  onSettings,
  onAdd,
  isPro,
  rcConfigured,
}: TopBarProps) {
  const showSettings = !!onSettings;
  return (
    <View style={styles.container}>
      {/* Upper-left glass circle: Settings in single-page mode, else Calendar */}
      <Touchable
        style={styles.glassBtn}
        onPress={showSettings ? onSettings : onCalendar}
        accessibilityRole="button"
        accessibilityLabel={showSettings ? 'Open settings' : 'Open calendar'}
      accessibilityState={{}}>
        <Feather name={showSettings ? 'settings' : 'calendar'} size={17} color={Colors.charcoalMuted} />
      </Touchable>

      {/* Time segment picker */}
      <View style={styles.segmentControl}>
        {segments.map((seg) => {
          const active = timeSegment === seg;
          const locked = !isWindowUnlocked(seg, isPro, rcConfigured);
          return (
              <Touchable
                key={seg}
                style={[styles.segment, active && styles.segmentActive]}
                onPress={() => onSegmentChange(seg)}
                accessibilityRole="button"
                // The lock icon is decorative; the label carries "locked" for screen readers (SIM-201).
                accessibilityLabel={locked ? `${seg} segment, locked` : `${seg} segment`}
                accessibilityState={{ selected: active }}
              >
              <View style={styles.segmentInner}>
                {/* Segment labels are chrome: capped, and they shrink to fit rather than push
                    the '+' button off screen at accessibility text sizes (goodparts-2tz). */}
                <Text
                  maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                  style={[
                    Typography.captionBold,
                    {
                      color: active ? Colors.charcoal : Colors.textMuted,
                      textTransform: 'capitalize',
                      letterSpacing: 0.2,
                      flexShrink: 1,
                    },
                  ]}
                >
                  {seg}
                </Text>
                {/* No style prop: `size`/`color` own the rendering. A style `opacity` would
                      still undercut the contrast floor we enforce on the shared text tokens,
                      and a style `fontSize` would override the `size` prop outright. */}
                  {locked && (
                    <Feather
                      name="lock"
                      size={11}
                      color={Colors.textMuted}
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                    />
                  )}
              </View>
            </Touchable>
          );
        })}
      </View>

      {/* Add button — accent circle */}
      <Touchable
        style={[styles.glassBtn, styles.addBtn]}
        onPress={onAdd}
        accessibilityRole="button"
        accessibilityLabel="Add new ritual"
      accessibilityState={{}}>
        <Text maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={styles.addIcon}>+</Text>
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
  },
  glassBtn: {
    width: HitTarget.min,
    height: HitTarget.min,
    borderRadius: HitTarget.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.5)',
    borderWidth: 0.5,
    borderColor: Colors.hairline,
  },
  glassIcon: {
    fontSize: 16,
    color: Colors.textTertiary,
    fontWeight: '600',
  },
  addBtn: {
    ...Glow.button,
    backgroundColor: Colors.accent,
    borderWidth: 0,
  },
  addIcon: {
    fontSize: 20,
    color: Colors.white,
    fontWeight: '600',
    lineHeight: 22,
  },
  segmentControl: {
    flexDirection: 'row',
    flexShrink: 1,
    marginHorizontal: 8,
    gap: 2,
    padding: 3,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(30,30,30,0.05)',
    borderWidth: 0.5,
    borderColor: 'rgba(30,30,30,0.04)',
  },
  segment: {
    flexShrink: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: HitTarget.min,
    borderRadius: Radius.pill,
    justifyContent: 'center',
  },
  segmentActive: {
    ...Elevation.raised,
    backgroundColor: Colors.white,
  },
  segmentInner: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
});
