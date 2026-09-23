import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Colors } from '../../design-tokens/colors';
import { Typography } from '../../design-tokens/typography';

interface RowProps {
  /** Feather glyph name. Typed so a wrong name is a compile error, not a blank row. */
  icon: React.ComponentProps<typeof Feather>['name'];
  title: string;
  detail?: string;
  toggle?: boolean;
  badge?: string;
  isLast?: boolean;
  onToggle?: () => void;
  onPress?: () => void;
}

export function Row({ icon, title, detail, toggle, badge, isLast, onToggle, onPress }: RowProps) {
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
      <Text style={[Typography.body, { color: '#1A1A1A', flex: 1 }]}>{title}</Text>
      {badge && <View style={styles.rowBadge}><Text style={styles.rowBadgeText}>{badge}</Text></View>}
      {toggle !== undefined ? (
        <TouchableOpacity
          style={[styles.toggle, toggle && styles.toggleOn]}
          onPress={onToggle}
          activeOpacity={0.8}
          accessibilityRole="switch"
          accessibilityLabel={title}
          accessibilityState={{ checked: toggle }}
          aria-checked={toggle}
        ><View style={[styles.toggleKnob, toggle && styles.toggleKnobOn]} /></TouchableOpacity>
      ) : (
        <>
          {detail && <Text style={[Typography.caption, { color: 'rgba(30,30,30,0.5)' }]}>{detail}</Text>}
          <Text
            style={{ color: 'rgba(30,30,30,0.3)', fontSize: 16 }}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >›</Text>
        </>
      )}
    </>
  );

  if (onPress && toggle === undefined) {
    return (
      <TouchableOpacity
        style={[styles.row, !isLast && styles.rowBorder]}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={rowLabel}
      >{inner}</TouchableOpacity>
    );
  }

  return <View style={[styles.row, !isLast && styles.rowBorder]}>{inner}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: Colors.hairline },
  rowIcon: { width: 30, height: 30, borderRadius: 8, backgroundColor: Colors.accent + '14', alignItems: 'center', justifyContent: 'center' },
  rowBadge: { backgroundColor: Colors.accent + '14', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  rowBadgeText: { fontFamily: Typography.captionBold.fontFamily, fontSize: 10, fontWeight: '700', color: Colors.accent, letterSpacing: 1.5 },
  toggle: { width: 44, height: 26, borderRadius: 13, backgroundColor: 'rgba(30,30,30,0.18)' },
  toggleOn: { backgroundColor: Colors.accent },
  toggleKnob: { position: 'absolute', top: 2, left: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' },
  toggleKnobOn: { left: 20 },
});
