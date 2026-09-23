import React from 'react';
import { TouchableOpacity, View, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';

interface CheckViewProps {
  checked: boolean;
  accent?: string;
  onToggle: () => void;
  /**
   * Names the thing being checked off. CheckView is generic, so the caller
   * supplies it. Required rather than optional: an unnamed checkbox announces
   * only "checkbox, checked", which in a list of rituals is indistinguishable
   * from every other row — so tsc, not review, enforces that it is set.
   */
  label: string;
}

export function CheckView({ checked, accent = Colors.accent, onToggle, label }: CheckViewProps) {
  return (
    <TouchableOpacity
      onPress={onToggle}
      activeOpacity={0.6}
      style={[
        styles.check,
        {
          borderColor: checked ? accent : 'rgba(30,30,30,0.22)',
          backgroundColor: checked ? accent : Colors.transparent,
        },
      ]}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      aria-checked={checked}
      hitSlop={{ top: 9, bottom: 9, left: 9, right: 9 }}
    >
      {checked && <View style={styles.innerDot} />}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.white,
  },
});
