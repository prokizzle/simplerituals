import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { AddRitualSheet } from './AddRitualSheet';

// Capture the props the editor hands its ScrollView: react-native-web drops the
// keyboard props on the floor, so the DOM cannot show them.
const scrollViewProps = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock('react-native', async (importOriginal) => {
  const rn = await importOriginal<typeof import('react-native')>();
  return {
    ...rn,
    ScrollView: (props: Record<string, unknown> & { children?: React.ReactNode }) => {
      scrollViewProps.push(props);
      return React.createElement(rn.View, null, props.children);
    },
  };
});

describe('AddRitualSheet keyboard handling', () => {
  it('scrolls the focused field above the keyboard and lets a drag dismiss it', () => {
    // The name field autofocuses, so the time field and its error sat under the
    // keyboard with nothing to bring them up.
    render(<AddRitualSheet visible onClose={() => {}} onSave={vi.fn()} />);

    const body = scrollViewProps.find((props) => props.keyboardShouldPersistTaps === 'handled');
    expect(body).toMatchObject({
      automaticallyAdjustKeyboardInsets: true,
      keyboardDismissMode: 'interactive',
    });
  });
});
