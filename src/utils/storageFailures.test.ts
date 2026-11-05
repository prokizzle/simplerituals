import { beforeEach, describe, expect, it, vi } from 'vitest';

// SIM-207: every swallowed AsyncStorage failure is reported, and each call keeps its fallback.
const h = vi.hoisted(() => ({
  getItem: vi.fn(),
  setItem: vi.fn(),
  report: vi.fn(),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: h.getItem, setItem: h.setItem },
}));
vi.mock('./reportHandledError', () => ({ reportHandledError: h.report }));

import {
  getEnabledWindows,
  getNotificationsEnabled,
  setEnabledWindows,
  setNotificationsEnabled,
} from '../notifications/prefs';
import { isOnboardingComplete, markOnboardingComplete } from './onboardingStorage';

const ALL_ON = { morning: true, afternoon: true, evening: true };
const MORNING_ONLY = { morning: true, afternoon: false, evening: false };
const failure = new Error('storage unavailable');

function expectReported(code: string) {
  expect(h.report).toHaveBeenCalledOnce();
  const [message, cause, context, scope] = h.report.mock.calls[0];
  expect(message).toBe('Local storage failed');
  expect(cause).toBeInstanceOf(Error);
  expect(context).toEqual({ code });
  expect(scope).toEqual({ tags: { storage_code: code }, fingerprint: ['local-storage', code] });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.getItem.mockRejectedValue(failure);
  h.setItem.mockRejectedValue(failure);
});

describe('storage failures are reported and fall back (SIM-207)', () => {
  it('reading the nudges switch reports and reads as off', async () => {
    expect(await getNotificationsEnabled()).toBe(false);
    expectReported('prefs.notificationsEnabled.read');
  });

  it('saving the nudges switch reports and does not throw', async () => {
    await expect(setNotificationsEnabled(true)).resolves.toBeUndefined();
    expectReported('prefs.notificationsEnabled.write');
  });

  it('reading the reminder windows reports and falls back to the morning alone', async () => {
    expect(await getEnabledWindows()).toEqual(MORNING_ONLY);
    expectReported('prefs.enabledWindows.read');
  });

  it('a corrupt saved window set reports and falls back to the morning alone', async () => {
    h.getItem.mockImplementation(async (key: string) => (
      key === 'simplerituals.enabledWindows' ? '{not json' : '3'
    ));
    expect(await getEnabledWindows()).toEqual(MORNING_ONLY);
    expectReported('prefs.enabledWindows.read');
  });

  it('saving the reminder windows reports, does not throw, and says it was not saved', async () => {
    await expect(setEnabledWindows(ALL_ON)).resolves.toBe(false);
    expectReported('prefs.enabledWindows.write');
  });

  it('reading onboarding state reports and reads as not complete', async () => {
    expect(await isOnboardingComplete()).toBe(false);
    expectReported('onboarding.complete.read');
  });

  it('marking onboarding complete reports and does not throw', async () => {
    await expect(markOnboardingComplete()).resolves.toBeUndefined();
    expectReported('onboarding.complete.write');
  });

  it('reports nothing when storage works', async () => {
    h.getItem.mockResolvedValue(null);
    h.setItem.mockResolvedValue(undefined);
    await getNotificationsEnabled();
    await setNotificationsEnabled(true);
    await getEnabledWindows();
    await setEnabledWindows(ALL_ON);
    await isOnboardingComplete();
    await markOnboardingComplete();
    expect(h.report).not.toHaveBeenCalled();
  });
});
