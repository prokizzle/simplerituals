import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { LayoutChangeEvent } from 'react-native';
import { useMeasuredHeight } from './useMeasuredHeight';

const layout = (height: number) =>
  ({ nativeEvent: { layout: { x: 0, y: 0, width: 100, height } } }) as LayoutChangeEvent;

describe('useMeasuredHeight', () => {
  it('starts at zero before the view lays out', () => {
    const { result } = renderHook(() => useMeasuredHeight());
    expect(result.current[0]).toBe(0);
  });

  it('rounds the measured height up so the content never ends under the view', () => {
    const { result } = renderHook(() => useMeasuredHeight());
    act(() => result.current[1](layout(171.2)));
    expect(result.current[0]).toBe(172);
  });

  it('follows the view as it grows', () => {
    const { result } = renderHook(() => useMeasuredHeight());
    act(() => result.current[1](layout(120)));
    act(() => result.current[1](layout(240)));
    expect(result.current[0]).toBe(240);
  });
});
