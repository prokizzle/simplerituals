import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSubmitGuard } from './useSubmitGuard';

describe('useSubmitGuard', () => {
  it('lets the first caller through', () => {
    const { result } = renderHook(() => useSubmitGuard());
    let claimed = false;
    act(() => { claimed = result.current.begin(); });
    expect(claimed).toBe(true);
    expect(result.current.busy).toBe(true);
  });

  it('refuses a second claim made in the same frame', () => {
    // The point of the ref. Both calls happen before React re-renders, so a guard
    // held in state would still read `busy === false` on the second one and let it
    // through. This is the case a component test cannot reach, because
    // fireEvent wraps each event in act() and flushes between them.
    const { result } = renderHook(() => useSubmitGuard());
    let first = false;
    let second = true;
    act(() => {
      first = result.current.begin();
      second = result.current.begin();
    });
    expect(first).toBe(true);
    expect(second).toBe(false);
  });

  it('refuses a second claim across renders too', () => {
    const { result } = renderHook(() => useSubmitGuard());
    act(() => { result.current.begin(); });
    let second = true;
    act(() => { second = result.current.begin(); });
    expect(second).toBe(false);
  });

  it('lets a caller through again after release, so a failure can be retried', () => {
    const { result } = renderHook(() => useSubmitGuard());
    act(() => { result.current.begin(); });
    act(() => { result.current.release(); });
    expect(result.current.busy).toBe(false);

    let retried = false;
    act(() => { retried = result.current.begin(); });
    expect(retried).toBe(true);
  });
});
