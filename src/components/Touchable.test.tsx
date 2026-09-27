import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Text } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Touchable } from './Touchable';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../hooks/useReducedMotion', () => ({
  useReducedMotion: () => motion.reduced,
}));

vi.mock('react-native', async (importOriginal) => {
  const React = await import('react');
  const original = await importOriginal<typeof import('react-native')>();

  const toDomStyle = (style: unknown): React.CSSProperties => {
    const flatStyle = original.StyleSheet.flatten(style) ?? {};
    const domStyle: React.CSSProperties = {};
    for (const [key, value] of Object.entries(flatStyle)) {
      if (key === 'transform' && Array.isArray(value)) {
        domStyle.transform = value
          .map((entry) => {
            const [name, amount] = Object.entries(entry)[0] ?? [];
            return typeof amount === 'number' ? `${name}(${amount})` : `${name}(${String(amount)})`;
          })
          .join(' ');
        continue;
      }

      if (key === 'shadowColor' || key === 'shadowOpacity' || key === 'shadowRadius' || key === 'shadowOffset' || key === 'elevation') {
        continue;
      }

      // React DOM accepts camelCase style keys directly, and numbers become px where appropriate.
      (domStyle as Record<string, unknown>)[key] = value;
    }
    return domStyle;
  };

  function MockPressable({
    accessibilityLabel,
    accessibilityRole,
    accessibilityState,
    children,
    disabled,
    onBlur,
    onFocus,
    onPress,
    style,
    ...props
  }: any) {
    const [pressed, setPressed] = React.useState(false);
    const resolvedStyle = typeof style === 'function' ? style({ pressed }) : style;
    const resolvedChildren = typeof children === 'function' ? children({ pressed }) : children;
    const isDisabled = disabled === true || accessibilityState?.disabled === true;

    return React.createElement(
      'button',
      {
        ...props,
        type: 'button',
        role: accessibilityRole,
        'aria-label': accessibilityLabel,
        'aria-disabled': isDisabled ? 'true' : undefined,
        onBlur: (event: any) => {
          setPressed(false);
          onBlur?.(event);
        },
        onFocus,
        onMouseDown: () => setPressed(true),
        onMouseUp: () => setPressed(false),
        onClick: isDisabled ? undefined : onPress,
        style: toDomStyle(resolvedStyle),
      },
      resolvedChildren,
    );
  }

  return {
    ...original,
    Pressable: MockPressable,
  };
});

describe('Touchable', () => {
  beforeEach(() => {
    motion.reduced = false;
  });

  it('uses the caller-supplied role, label, and state', () => {
    render(
      <Touchable
        accessibilityRole="button"
        accessibilityLabel="Open settings"
        accessibilityState={{}}
        onPress={() => {}}
      >
        <Text>Settings</Text>
      </Touchable>,
    );

    expect(screen.getByRole('button', { name: 'Open settings' })).toBeInTheDocument();
  });

  it('announces disabled and blocks presses when disabled', () => {
    const onPress = vi.fn();
    render(
      <Touchable
        accessibilityRole="button"
        accessibilityLabel="Retry loading the plans"
        accessibilityState={{ disabled: true, busy: true }}
        disabled
        onPress={onPress}
      >
        <Text>Retry</Text>
      </Touchable>,
    );

    const button = screen.getByRole('button', { name: 'Retry loading the plans' });
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
  });

  it('applies the shared pressed feedback by default', () => {
    render(
      <Touchable
        accessibilityRole="button"
        accessibilityLabel="Preview pack"
        accessibilityState={{}}
        onPress={() => {}}
      >
        <Text>Preview</Text>
      </Touchable>,
    );

    const button = screen.getByRole('button', { name: 'Preview pack' });
    fireEvent.mouseDown(button);
    expect(button).toHaveStyle({ transform: 'scale(0.97)' });
    expect(button.childElementCount).toBeGreaterThan(1);
  });

  it('skips the shared press scale when reduced motion is on', () => {
    motion.reduced = true;
    render(
      <Touchable
        accessibilityRole="button"
        accessibilityLabel="Preview pack"
        accessibilityState={{}}
        onPress={() => {}}
      >
        <Text>Preview</Text>
      </Touchable>,
    );

    const button = screen.getByRole('button', { name: 'Preview pack' });
    fireEvent.mouseDown(button);
    expect(button).not.toHaveStyle({ transform: 'scale(0.97)' });
  });

  it('skips the shared pressed feedback when feedback is none', () => {
    render(
      <Touchable
        accessibilityRole="button"
        accessibilityLabel="Dismiss pack preview"
        accessibilityState={{}}
        feedback="none"
        onPress={() => {}}
      >
        <Text>Dismiss</Text>
      </Touchable>,
    );

    const button = screen.getByRole('button', { name: 'Dismiss pack preview' });
    fireEvent.mouseDown(button);
    expect(button).not.toHaveStyle({ transform: 'scale(0.97)' });
    expect(button.childElementCount).toBe(1);
  });

  it('renders the shared focus ring on focus', () => {
    render(
      <Touchable
        accessibilityRole="button"
        accessibilityLabel="Open calendar"
        accessibilityState={{}}
        onPress={() => {}}
        style={{ borderRadius: 16 }}
      >
        <Text>Calendar</Text>
      </Touchable>,
    );

    const button = screen.getByRole('button', { name: 'Open calendar' });
    fireEvent.focus(button);
    expect(button.lastElementChild).toHaveStyle({ borderColor: Colors.accent });
  });
});
