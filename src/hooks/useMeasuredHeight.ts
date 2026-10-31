import { useCallback, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

/**
 * The rounded-up height of the view that receives `onLayout`. Onboarding uses it to end each
 * screen at the footer's top, since the footer grows with accessibility text sizes (goodparts-2tz).
 */
export function useMeasuredHeight(): [number, (event: LayoutChangeEvent) => void] {
  const [height, setHeight] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setHeight(Math.ceil(event.nativeEvent.layout.height));
  }, []);
  return [height, onLayout];
}
