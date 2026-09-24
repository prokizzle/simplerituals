import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { MockInstance } from 'vitest';
import * as Sentry from '@sentry/react-native';
import { reportHandledError } from './reportHandledError';

describe('reportHandledError', () => {
  // `restoreMocks` is not enabled in vitest.config.ts, so a spy left in place here
  // would leak a silenced console.error into every suite that runs after this one.
  let consoleError: MockInstance<typeof console.error>;

  beforeEach(() => {
    vi.mocked(Sentry.captureException).mockClear();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it('forwards a caught Error to Sentry unchanged', () => {
    const cause = new Error('network down');

    reportHandledError('Sync ritual failed', cause);

    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    const [reported] = vi.mocked(Sentry.captureException).mock.calls[0];
    expect(reported).toBe(cause);
  });

  it('still reports when the caught value is not an Error', () => {
    // React Native rejects with a bare string in places; dropping those would
    // hide exactly the failures that are hardest to reproduce.
    reportHandledError('Delete failed', 'permission-denied');

    const [reported, options] = vi.mocked(Sentry.captureException).mock.calls[0];
    expect(reported).toBeInstanceOf(Error);
    expect((reported as Error).message).toBe('Delete failed');
    expect((options as { extra: Record<string, unknown> }).extra.cause).toBe('permission-denied');
  });

  it('keeps the console call so failures stay visible without a DSN', () => {
    const cause = new Error('boom');

    reportHandledError('Postpone failed', cause);

    expect(consoleError).toHaveBeenCalledWith('Postpone failed', cause);
  });

  it('merges caller context into the Sentry event', () => {
    reportHandledError('Sync completion failed', new Error('x'), { ritualId: 'r1' });

    const [, options] = vi.mocked(Sentry.captureException).mock.calls[0];
    expect((options as { extra: Record<string, unknown> }).extra).toMatchObject({
      message: 'Sync completion failed',
      ritualId: 'r1',
    });
  });

  it('passes tags and a fingerprint through to Sentry', () => {
    reportHandledError('Sign-in failed', new Error('x'), { code: 'c' }, {
      tags: { 'signin.code': 'c' },
      fingerprint: ['sign-in-failed', 'c'],
    });

    const [, options] = vi.mocked(Sentry.captureException).mock.calls[0];
    expect(options).toEqual({
      extra: { message: 'Sign-in failed', code: 'c' },
      tags: { 'signin.code': 'c' },
      fingerprint: ['sign-in-failed', 'c'],
    });
  });

  it('adds no scope to the event when the caller gives none', () => {
    reportHandledError('Postpone failed', new Error('x'));

    const [, options] = vi.mocked(Sentry.captureException).mock.calls[0];
    expect(options).toEqual({ extra: { message: 'Postpone failed' } });
  });
});
