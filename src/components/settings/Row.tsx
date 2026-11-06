import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from '../Touchable';
import { Feather } from '@expo/vector-icons';
import { Colors } from '../../design-tokens/colors';
import { Typography } from '../../design-tokens/typography';
import { Radius } from '../../design-tokens/spacing';

// The drawn switch is 44x26 (ADR 017 keeps it over the platform Switch). Its hit area grows to
// 48x48, which clears both 44pt (iOS) and 48dp (Android); the row's 14pt padding leaves room for it.
export const SWITCH_SIZE = { width: 44, height: 26 } as const;
export const SWITCH_HIT_SLOP = { top: 11, bottom: 11, left: 2, right: 2 } as const;

interface RowProps {
  /** Feather glyph name. Typed so a wrong name is a compile error, not a blank row. */
  icon: React.ComponentProps<typeof Feather>['name'];
  title: string;
  detail?: string;
  toggle?: boolean;
  badge?: string;
  isLast?: boolean;
  /** A switch that is shown but takes no tap yet (a reminder switch before its saved value loads). */
  disabled?: boolean;
  onToggle?: () => void;
  onPress?: () => void;
}

export function Row({ icon, title, detail, toggle, badge, isLast, disabled, onToggle, onPress }: RowProps) {
  // The row's own text names the control, since an explicit label replaces —
  // rather than adds to — the name React Native derives from child text.
  // `detail` is folded in only for the whole-row button, which is the branch
  // that actually renders it; the switch branch does not, and announcing text
  // that is not on screen would describe a row the user cannot see.
  const rowLabel = detail ? `${title}, ${detail}` : title;
  const inner = (
    <>
      <View style={styles.rowIcon}>
        <Feather name={icon} size={15} color={Colors.accent} accessibilityElementsHidden importantForAccessibility="no" />
      </View>
      {/* A switch row is one screen-reader stop: the switch is named after the title, so the title
          itself is hidden rather than read a second time (goodparts-2wl). */}
      <Text style={[Typography.body, { color: '#1A1A1A', flex: 1 }]} aria-hidden={toggle !== undefined || undefined}>{title}</Text>
      {badge && <View style={styles.rowBadge}><Text style={styles.rowBadgeText}>{badge}</Text></View>}
      {toggle !== undefined ? (
        <Touchable
          style={[styles.toggle, toggle && styles.toggleOn]}
          onPress={onToggle}
          disabled={disabled}
          hitSlop={SWITCH_HIT_SLOP}
          accessibilityRole="switch"
          accessibilityLabel={title}
          accessibilityState={{ checked: toggle }}
          aria-checked={toggle}
        ><View style={[styles.toggleKnob, toggle && styles.toggleKnobOn]} /></Touchable>
      ) : (
        <>
          {detail && <Text style={[Typography.caption, { color: Colors.textMuted }]}>{detail}</Text>}
          {/* A row that does nothing on tap (a locked reminder, SIM-241) gets no chevron. */}
          {onPress && (
            <Text
              style={{ color: Colors.textMuted, fontSize: 16 }}
              accessibilityElementsHidden
              importantForAccessibility="no"
            >›</Text>
          )}
        </>
      )}
    </>
  );

  if (onPress && toggle === undefined) {
    return (
      <Touchable
        style={[styles.row, !isLast && styles.rowBorder]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={rowLabel}
      accessibilityState={{}}>{inner}</Touchable>
    );
  }

  return <View style={[styles.row, !isLast && styles.rowBorder]}>{inner}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: Colors.hairline },
  rowIcon: { width: 30, height: 30, borderRadius: Radius.xs, backgroundColor: Colors.accent + '14', alignItems: 'center', justifyContent: 'center' },
  rowBadge: { backgroundColor: Colors.accent + '14', paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.xs },
  rowBadgeText: { fontFamily: Typography.captionBold.fontFamily, fontSize: 10, fontWeight: '700', color: Colors.accent, letterSpacing: 1.5 },
  toggle: { ...SWITCH_SIZE, borderRadius: Radius.pill, backgroundColor: Colors.switchTrackOff },
  toggleOn: { backgroundColor: Colors.accent },
  toggleKnob: { position: 'absolute', top: 2, left: 2, width: 22, height: 22, borderRadius: Radius.pill, backgroundColor: Colors.switchThumb },
  toggleKnobOn: { left: 20 },
});
