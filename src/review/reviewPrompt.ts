import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { APP_VERSION } from '../config/links';
import { isOnboardingComplete } from '../utils/onboardingStorage';
import { reportHandledError } from '../utils/reportHandledError';
import { track } from '../analytics/analytics';

/** Kept days (at least one ritual done that day) before we ask for a rating. */
export const REVIEW_AFTER_KEPT_DAYS = 7;
/** How long after a purchase flow we stay quiet, so the ask never rides on a paywall. */
export const PURCHASE_QUIET_MS = 10 * 60 * 1000;

const PROMPTED_VERSION_KEY = 'simplerituals.reviewPromptedVersion';

let lastPurchaseFlowAt: number | null = null;

/** Called when a purchase or restore starts and ends. */
export function notePurchaseFlow(now: number = Date.now()): void {
  lastPurchaseFlowAt = now;
}

export interface ReviewGate {
  keptDays: number;
  appVersion: string;
  /** App version we last asked on, or null if we never have on this install. */
  promptedVersion: string | null;
  onboardingComplete: boolean;
  /** ms since the last purchase flow, or null if there has been none this session. */
  msSincePurchaseFlow: number | null;
}

/**
 * Whether this all-clear is the moment to ask for an App Store rating (SIM-187).
 * Pure: every input is gathered by maybeRequestReview.
 */
export function shouldRequestReview(gate: ReviewGate): boolean {
  if (!gate.onboardingComplete) return false;
  if (gate.keptDays < REVIEW_AFTER_KEPT_DAYS) return false;
  if (gate.promptedVersion === gate.appVersion) return false;
  const inPurchaseQuiet =
    gate.msSincePurchaseFlow !== null && gate.msSincePurchaseFlow < PURCHASE_QUIET_MS;
  return !inPurchaseQuiet;
}

async function readPromptedVersion(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PROMPTED_VERSION_KEY);
  } catch {
    // Unreadable storage reads as "asked already": skipping one ask beats nagging.
    return APP_VERSION;
  }
}

/**
 * Ask for a rating on a window's all-clear, if the gate allows. Fire-and-forget:
 * callers don't await it, and it never throws.
 */
export async function maybeRequestReview(keptDays: number, now: number = Date.now()): Promise<void> {
  try {
    const gate: ReviewGate = {
      keptDays,
      appVersion: APP_VERSION,
      promptedVersion: await readPromptedVersion(),
      onboardingComplete: await isOnboardingComplete(),
      msSincePurchaseFlow: lastPurchaseFlowAt === null ? null : now - lastPurchaseFlowAt,
    };
    if (!shouldRequestReview(gate)) return;
    if (!(await StoreReview.isAvailableAsync())) return;
    // Record first: if the sheet throws, we still don't ask again this version.
    await AsyncStorage.setItem(PROMPTED_VERSION_KEY, APP_VERSION);
    // That the app asked; the OS decides whether the sheet shows and never says (decision 035).
    track('review_prompt_requested');
    await StoreReview.requestReview();
  } catch (error) {
    reportHandledError('Review prompt failed', error);
  }
}

/** Test-only: forget the purchase-flow timestamp between tests. */
export function resetReviewPromptForTests(): void {
  lastPurchaseFlowAt = null;
}
