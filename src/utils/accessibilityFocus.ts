import type { Component, RefObject } from 'react';
import { AccessibilityInfo, Platform, findNodeHandle } from 'react-native';

/** Lets the unmount and the new step's layout settle first; an immediate focus move is dropped. */
export const FOCUS_DELAY_MS = 300;

const NOOP = () => {};

/**
 * Moves screen-reader focus to a mounted view after FOCUS_DELAY_MS; a view gone by then is
 * skipped. Returns a cancel for effect cleanup. On web it does nothing: react-native-web's
 * findNodeHandle throws, and the DOM moves focus its own way. Component tests mock this module
 * at its boundary all the same, so they assert the ref rather than the no-op.
 */
export function focusAccessibilityLater(ref: RefObject<Component | null>): () => void {
  if (Platform.OS === 'web') return NOOP;
  const timer = setTimeout(() => {
    const tag = findNodeHandle(ref.current);
    if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
  }, FOCUS_DELAY_MS);
  return () => clearTimeout(timer);
}
