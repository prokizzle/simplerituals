import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Alert } from 'react-native';
import { PacksView } from './PacksView';
import { PACKS } from '../data/packs';

const mocks = vi.hoisted(() => ({
  switchToPack: vi.fn(),
  isSwitching: false,
  isPro: false,
}));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('../revenuecat/provider', () => ({
  useRevenueCat: () => ({ isPro: mocks.isPro }),
}));

vi.mock('./PaywallView', () => ({ PaywallView: () => 'PAYWALL' }));

vi.mock('../store/ritualStore', () => {
  const state = () => ({
    activePackId: 'slow',
    isSwitching: mocks.isSwitching,
    switchToPack: mocks.switchToPack,
  });
  const useRitualStore = (selector: (value: ReturnType<typeof state>) => unknown) =>
    selector(state());
  useRitualStore.getState = state;
  return { useRitualStore };
});

// The Editor's-pick "Switch to this set" button is the shortest path to the
// handler; the preview sheet routes through the same one.
const switchToFeatured = () => fireEvent.click(screen.getByText('Switch to this set'));

describe('PacksView switching', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.switchToPack.mockResolvedValue(true);
    mocks.isSwitching = false;
    mocks.isPro = true;
  });

  it('switches to a set the user is entitled to', async () => {
    render(<PacksView />);
    switchToFeatured();
    await waitFor(() => expect(mocks.switchToPack).toHaveBeenCalledOnce());
  });

  // switchToPack resolves false for a rejected or timed-out pack write. The
  // handler used to drop that answer on the floor, so a failed switch looked
  // exactly like a successful one: sheet closed, old set still there.
  it('reports a switch that did not land', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    mocks.switchToPack.mockResolvedValue(false);

    render(<PacksView />);
    switchToFeatured();

    await waitFor(() => expect(alert).toHaveBeenCalledOnce());
    expect(alert.mock.calls[0][0]).toBe('Could not switch sets');
    alert.mockRestore();
  });

  it('says nothing when the switch lands', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});

    render(<PacksView />);
    switchToFeatured();

    await waitFor(() => expect(mocks.switchToPack).toHaveBeenCalledOnce());
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  // The store refuses concurrent switches by resolving false. Treating that as
  // a failure would raise an alarm over a double tap.
  it('ignores a tap while a switch is already running', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    mocks.isSwitching = true;

    render(<PacksView />);
    switchToFeatured();

    await waitFor(() => expect(mocks.switchToPack).not.toHaveBeenCalled());
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  // Closing the sheet was the only feedback a switch ever gave, so closing it on
  // a failure told the user the opposite of what happened. It stays up, which is
  // also where the retry lives.
  it('keeps the preview sheet open when the switch fails', async () => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    mocks.switchToPack.mockResolvedValue(false);

    render(<PacksView />);
    fireEvent.click(screen.getByText('After a Hard Year'));
    fireEvent.click(screen.getAllByText('Switch to this set').at(-1)!);

    await waitFor(() => expect(alert).toHaveBeenCalledOnce());
    expect(screen.getByText("WHAT'S INSIDE")).toBeInTheDocument();
    alert.mockRestore();
  });
});

// Decision 036 (goodparts-je8r): every pack is open, the ones marked free: false included. These
// run the real window gate with a free user.
describe('PacksView with every pack free', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.switchToPack.mockResolvedValue(true);
    mocks.isSwitching = false;
    mocks.isPro = false;
  });

  it('switches a free user to a pack that used to need Pro, with no paywall', async () => {
    const wind = PACKS.find((pack) => pack.id === 'wind')!;
    expect(wind.free).toBe(false);
    render(<PacksView />);

    fireEvent.click(screen.getByLabelText(`Preview ${wind.name}, ${wind.count} rituals by ${wind.by}`));
    fireEvent.click(screen.getByRole('button', { name: `Switch to ${wind.name}` }));

    await waitFor(() => expect(mocks.switchToPack).toHaveBeenCalledWith(wind));
    expect(screen.queryByText('PAYWALL')).toBeNull();
  });

  it('shows no Plus badge and no Rituals+ filter', () => {
    render(<PacksView />);

    expect(screen.queryByText('Plus')).toBeNull();
    expect(screen.queryByText('Rituals+')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rituals+ filter' })).toBeNull();
    expect(screen.getByRole('button', { name: 'All filter' })).toBeInTheDocument();
  });
});
