import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
  type AccessibilityState,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Colors } from '../design-tokens/colors';
import { useReducedMotion } from '../hooks/useReducedMotion';

const LIGHT_PRESS_TINT = `${Colors.accent}14`;
const DARK_PRESS_TINT = '#FFFFFF24';

const DARK_BACKGROUNDS = new Set([
  '#000',
  '#000000',
  Colors.accent.toLowerCase(),
  Colors.charcoal.toLowerCase(),
  Colors.forest.toLowerCase(),
  Colors.textPrimary.toLowerCase(),
]);

type TouchableFeedback = 'default' | 'none';

interface TouchableProps extends Omit<
  PressableProps,
  'accessibilityLabel' | 'accessibilityRole' | 'accessibilityState' | 'children' | 'style'
> {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityRole: AccessibilityRole;
  accessibilityLabel: string;
  accessibilityState: AccessibilityState;
  feedback?: TouchableFeedback;
  pressedTintColor?: string;
}

function normalizeColor(color: string): string {
  return color.replace(/\s+/g, '').toLowerCase();
}

function pickPressedTintColor(
  backgroundColor: ViewStyle['backgroundColor'],
  override?: string,
): string {
  if (override) return override;
  if (typeof backgroundColor !== 'string') return LIGHT_PRESS_TINT;
  return DARK_BACKGROUNDS.has(normalizeColor(backgroundColor))
    ? DARK_PRESS_TINT
    : LIGHT_PRESS_TINT;
}

export function Touchable({
  children,
  style,
  accessibilityRole,
  accessibilityLabel,
  accessibilityState,
  disabled = false,
  feedback = 'default',
  pressedTintColor,
  onBlur,
  onFocus,
  ...props
}: TouchableProps) {
  const [focused, setFocused] = useState(false);
  const reducedMotion = useReducedMotion();
  const resolvedStyle = StyleSheet.flatten(style) ?? {};
  const borderRadius = typeof resolvedStyle.borderRadius === 'number'
    ? resolvedStyle.borderRadius
    : undefined;
  const baseTransform = Array.isArray(resolvedStyle.transform) ? resolvedStyle.transform : [];
  const tintColor = pickPressedTintColor(resolvedStyle.backgroundColor, pressedTintColor);
  const mergedState = disabled && accessibilityState.disabled === undefined
    ? { ...accessibilityState, disabled: true }
    : accessibilityState;

  return (
    <Pressable
      {...props}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={mergedState}
      disabled={disabled}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      style={({ pressed }) => [
        styles.base,
        style,
        disabled && styles.disabled,
        focused && styles.focusShadow,
        feedback === 'default' && pressed && !reducedMotion && { transform: [...baseTransform, { scale: 0.97 }] },
      ]}
    >
      {({ pressed }) => (
        <>
          {children}
          {feedback === 'default' && pressed && !disabled ? (
            <View
              pointerEvents="none"
              style={[
                styles.pressTint,
                borderRadius !== undefined && { borderRadius },
                { backgroundColor: tintColor },
              ]}
            />
          ) : null}
          {focused ? (
            <View
              pointerEvents="none"
              style={[
                styles.focusRing,
                borderRadius !== undefined && { borderRadius },
              ]}
            />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    position: 'relative',
  },
  disabled: {
    opacity: 0.45,
  },
  focusShadow: {
    shadowColor: Colors.accent,
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 2,
  },
  pressTint: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  focusRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 2,
    borderColor: Colors.accent,
  },
});
