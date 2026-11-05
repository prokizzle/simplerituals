import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  isAvailableAsync: vi.fn(() => Promise.resolve(true)),
  requestReview: vi.fn(() => Promise.resolve()),
  onboardingComplete: true,
  reportHandledError: vi.fn(),
  track: vi.fn(),
}));
vi.mock('../analytics/analytics', () => ({ track: mocks.track }));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn((k: string) => Promise.resolve(mocks.storage.get(k) ?? null)),
    setItem: vi.fn((k: string, v: string) => {
      mocks.storage.set(k, v);
      return Promise.resolve();
    }),
  },
}));
vi.mock('expo-store-review', () => ({
  isAvailableAsync: mocks.isAvailableAsync,
  requestReview: mocks.requestReview,
}));
vi.mock('../config/links', () => ({ APP_VERSION: '1.0.2' }));
vi.mock('../utils/onboardingStorage', () => ({
  isOnboardingComplete: () => Promise.resolve(mocks.onboardingComplete),
}));
vi.mock('../utils/reportHandledError', () => ({ reportHandledError: mocks.reportHandledError }));

import {
  maybeRequestReview,
  notePurchaseFlow,
  PURCHASE_QUIET_MS,
  resetReviewPromptForTests,
  REVIEW_AFTER_KEPT_DAYS,
  shouldRequestReview,
  type ReviewGate,
} from './reviewPrompt';

const gate = (overrides: Partial<ReviewGate> = {}): ReviewGate => ({
  keptDays: REVIEW_AFTER_KEPT_DAYS,
  appVersion: '1.0.2',
  promptedVersion: null,
  onboardingComplete: true,
  msSincePurchaseFlow: null,
  ...overrides,
});

describe('shouldRequestReview', () => {
  it('asks on the threshold kept day and after it', () => {
    expect(shouldRequestReview(gate())).toBe(true);
    expect(shouldRequestReview(gate({ keptDays: REVIEW_AFTER_KEPT_DAYS + 5 }))).toBe(true);
  });

  it('waits until the threshold', () => {
    expect(shouldRequestReview(gate({ keptDays: REVIEW_AFTER_KEPT_DAYS - 1 }))).toBe(false);
  });

  it('asks at most once per app version', () => {
    expect(shouldRequestReview(gate({ promptedVersion: '1.0.2' }))).toBe(false);
    expect(shouldRequestReview(gate({ promptedVersion: '1.0.1' }))).toBe(true);
  });

  it('never asks before onboarding is finished', () => {
    expect(shouldRequestReview(gate({ onboardingComplete: false }))).toBe(false);
  });

  it('stays quiet right after a purchase flow', () => {
    expect(shouldRequestReview(gate({ msSincePurchaseFlow: 1_000 }))).toBe(false);
    expect(shouldRequestReview(gate({ msSincePurchaseFlow: PURCHASE_QUIET_MS - 1 }))).toBe(false);
    expect(shouldRequestReview(gate({ msSincePurchaseFlow: PURCHASE_QUIET_MS }))).toBe(true);
  });
});

describe('maybeRequestReview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.storage.clear();
    mocks.onboardingComplete = true;
    mocks.isAvailableAsync.mockResolvedValue(true);
    resetReviewPromptForTests();
  });

  it('checks availability, asks once, and remembers the version', async () => {
    await maybeRequestReview(REVIEW_AFTER_KEPT_DAYS);
    await maybeRequestReview(REVIEW_AFTER_KEPT_DAYS + 1);

    expect(mocks.isAvailableAsync).toHaveBeenCalledTimes(1);
    expect(mocks.requestReview).toHaveBeenCalledTimes(1);
    expect(mocks.storage.get('simplerituals.reviewPromptedVersion')).toBe('1.0.2');
    // The ask itself, once; whether the OS showed the sheet is never known (goodparts-1fnw).
    expect(mocks.track.mock.calls).toEqual([['review_prompt_requested']]);
  });

  it('does not ask or remember when the store sheet is unavailable', async () => {
    mocks.isAvailableAsync.mockResolvedValue(false);

    await maybeRequestReview(REVIEW_AFTER_KEPT_DAYS);

    expect(mocks.requestReview).not.toHaveBeenCalled();
    expect(mocks.storage.size).toBe(0);
    expect(mocks.track).not.toHaveBeenCalled();
  });

  it('does not ask right after a purchase flow', async () => {
    notePurchaseFlow(1_000);

    await maybeRequestReview(REVIEW_AFTER_KEPT_DAYS, 2_000);

    expect(mocks.requestReview).not.toHaveBeenCalled();
  });

  it('reports and swallows a failing store sheet', async () => {
    mocks.requestReview.mockRejectedValueOnce(new Error('sheet'));

    await expect(maybeRequestReview(REVIEW_AFTER_KEPT_DAYS)).resolves.toBeUndefined();
    expect(mocks.reportHandledError).toHaveBeenCalledWith('Review prompt failed', expect.any(Error));
  });
});
