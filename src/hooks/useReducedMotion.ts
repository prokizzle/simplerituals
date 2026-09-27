import { useSyncExternalStore } from 'react';
import {
  AccessibilityInfo,
  type ModalProps,
} from 'react-native';

type ModalAnimationType = NonNullable<ModalProps['animationType']>;

let reducedMotion = true;
let generation = 0;
let subscription: { remove?: () => void } | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function start() {
  const currentGeneration = ++generation;
  if (
    typeof AccessibilityInfo.isReduceMotionEnabled !== 'function'
    || typeof AccessibilityInfo.addEventListener !== 'function'
  ) {
    reducedMotion = false;
    notify();
    return;
  }

  let changed = false;
  subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
    if (currentGeneration !== generation) return;
    changed = true;
    reducedMotion = enabled;
    notify();
  });

  AccessibilityInfo.isReduceMotionEnabled()
    .then((enabled) => {
      if (currentGeneration !== generation || changed) return;
      reducedMotion = enabled;
      notify();
    })
    .catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) start();
  return () => {
    listeners.delete(listener);
    if (listeners.size !== 0) return;
    generation += 1;
    subscription?.remove?.();
    subscription = null;
    reducedMotion = true;
  };
}

function getSnapshot() {
  return reducedMotion;
}

export function getModalAnimationType(reducedMotion: boolean): ModalAnimationType {
  return reducedMotion ? 'none' : 'slide';
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
