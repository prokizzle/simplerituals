import { describe, it, expect } from 'vitest';
import { isSignInActive, trackSignIn } from './signInActivity';

describe('trackSignIn', () => {
  it('reports a sign-in as active only while it runs', async () => {
    expect(isSignInActive()).toBe(false);
    let release: () => void = () => undefined;
    const pending = trackSignIn(
      () => new Promise<string>((resolve) => {
        release = () => resolve('done');
      }),
    );
    expect(isSignInActive()).toBe(true);
    release();
    await expect(pending).resolves.toBe('done');
    expect(isSignInActive()).toBe(false);
  });

  it('stays active until every overlapping sign-in settles, including a failed one', async () => {
    let failFirst: (error: Error) => void = () => undefined;
    let finishSecond: () => void = () => undefined;
    const first = trackSignIn(() => new Promise<void>((_resolve, reject) => {
      failFirst = reject;
    }));
    const second = trackSignIn(() => new Promise<void>((resolve) => {
      finishSecond = resolve;
    }));
    failFirst(new Error('cancelled'));
    await expect(first).rejects.toThrow('cancelled');
    expect(isSignInActive()).toBe(true);
    finishSecond();
    await second;
    expect(isSignInActive()).toBe(false);
  });

  it('settles a sign-in that throws synchronously', async () => {
    await expect(trackSignIn(() => {
      throw new Error('sync');
    })).rejects.toThrow('sync');
    expect(isSignInActive()).toBe(false);
  });
});
