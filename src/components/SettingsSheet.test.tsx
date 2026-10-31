import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ModalProps } from 'react-native';
import { SettingsSheet } from './SettingsSheet';

// The sheet's contract with the platform is the Modal's props: a page sheet that iOS lets
// the person swipe away (allowSwipeDismissal), reporting the gesture and Android's Back
// through onRequestClose. react-native-web's Modal drops those props, so record them.
const modal = vi.hoisted(() => ({ lastProps: null as ModalProps | null }));
vi.mock('react-native', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-native')>();
  const React = await import('react');
  return {
    ...actual,
    Modal: (props: ModalProps) => {
      modal.lastProps = props;
      return props.visible ? React.createElement(React.Fragment, null, props.children) : null;
    },
  };
});

// A sheet is its own window: insets have to be measured for it, not inherited from the
// screen behind it. Mark the provider so the test can see Settings sits inside one.
vi.mock('react-native-safe-area-context', async () => {
  const React = await import('react');
  return {
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement('div', { 'data-testid': 'sheet-safe-area' }, children),
  };
});

vi.mock('./SettingsView', () => ({
  SettingsView: ({ onBack }: { onBack?: () => void }) => (
    <button type="button" aria-label="Back to today" onClick={onBack}>Settings screen</button>
  ),
}));

describe('SettingsSheet', () => {
  beforeEach(() => {
    modal.lastProps = null;
  });

  it('presents Settings as a page sheet the person can swipe away on iOS', () => {
    render(<SettingsSheet visible onClose={vi.fn()} />);
    expect(modal.lastProps?.presentationStyle).toBe('pageSheet');
    expect(modal.lastProps?.allowSwipeDismissal).toBe(true);
  });

  it('routes the swipe-down and Android Back (onRequestClose) to onClose', () => {
    const onClose = vi.fn();
    render(<SettingsSheet visible onClose={onClose} />);
    expect(modal.lastProps?.onRequestClose).toBe(onClose);
  });

  it('gives Settings its own safe-area measurement and the back affordance', () => {
    const onClose = vi.fn();
    render(<SettingsSheet visible onClose={onClose} />);
    const settings = screen.getByText('Settings screen');
    expect(screen.getByTestId('sheet-safe-area')).toContainElement(settings);
    settings.click();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('renders nothing while hidden', () => {
    render(<SettingsSheet visible={false} onClose={vi.fn()} />);
    expect(modal.lastProps?.visible).toBe(false);
    expect(screen.queryByText('Settings screen')).toBeNull();
  });
});
