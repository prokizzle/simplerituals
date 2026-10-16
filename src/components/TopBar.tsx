import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { HitTarget } from '../design-tokens/spacing';
import { Typography } from '../design-tokens/typography';
import { TimeOfDay } from '../data/rituals';
import { isWindowUnlocked } from '../config/windowAccess';
import { Feather } from '@expo/vector-icons';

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
                <Text
                  style={[
                    Typography.captionBold,
                    {
                      color: active ? Colors.charcoal : Colors.textMuted,
                      textTransform: 'capitalize',
                      letterSpacing: 0.2,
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
        <Text style={styles.addIcon}>+</Text>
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
    backgroundColor: Colors.accent,
    borderWidth: 0,
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 4,
  },
  addIcon: {
    fontSize: 20,
    color: Colors.white,
    fontWeight: '600',
    lineHeight: 22,
  },
  segmentControl: {
    flexDirection: 'row',
    gap: 2,
    padding: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(30,30,30,0.05)',
    borderWidth: 0.5,
    borderColor: 'rgba(30,30,30,0.04)',
  },
  segment: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: HitTarget.min,
    borderRadius: 999,
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: Colors.white,
    shadowColor: 'rgba(30,30,30,0.08)',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 1,
    shadowRadius: 2,
    elevation: 1,
  },
  segmentInner: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
