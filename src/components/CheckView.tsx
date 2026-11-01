import React from 'react';
import {
  View,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { Radius } from '../design-tokens/spacing';

/** The ring's drawn size. */
export const CHECK_SIZE = 26;

/**
 * Grows the 26pt ring's touch area to 48x48, clearing 44pt and 48dp. It is lopsided because
 * `RitualRow` draws the ring 4pt from the row's left edge and a slop never reaches past the
 * parent; the right side takes the rest, and the row's gap to the detail button holds it so the
 * two targets meet without overlapping. `RitualRow.test.tsx` pins both.
 */
export const CHECK_HIT_SLOP = { top: 11, bottom: 11, left: 4, right: 18 } as const;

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
    <Touchable
      onPress={onToggle}
      style={[
        styles.check,
        {
          borderColor: checked ? accent : Colors.checkRing,
          backgroundColor: checked ? accent : Colors.transparent,
        },
      ]}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      aria-checked={checked}
      hitSlop={CHECK_HIT_SLOP}
    >
      {checked && <View style={styles.innerDot} />}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  check: {
    width: CHECK_SIZE,
    height: CHECK_SIZE,
    borderRadius: Radius.pill,
    borderWidth: 1.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerDot: {
    width: 10,
    height: 10,
    borderRadius: Radius.pill,
    backgroundColor: Colors.white,
  },
});
