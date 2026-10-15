import { describe, expect, it } from 'vitest';
import { testLabSignal, testLabTags } from './testLabDevice';

// GOO-1112: the values below are the ones the triaged Test Lab events carried, or Android's own
// formats for them. The real-device rows are phones that sent real errors.
describe('testLabSignal', () => {
  it('finds the pre-launch robot by its build id in the fingerprint alone', () => {
    expect(
      testLabSignal('android', {
        Fingerprint: 'OnePlus/OnePlus8Pro/OnePlus8Pro:11/QKR1.191246.002/2210061200:userdebug/dev-keys',
        Model: 'unrecognised',
      }),
    ).toBe('prelaunch_build');
  });

  it('finds it by its emulated model when the fingerprint says otherwise', () => {
    expect(testLabSignal('android', { Fingerprint: 'OnePlus/x/y:11/OTHER/1:user/release-keys', Model: 'OnePlus8Pro', Brand: 'OnePlus' })).toBe(
      'prelaunch_build',
    );
  });

  it('finds Google\'s generic emulator images by model or product', () => {
    expect(testLabSignal('android', { Model: 'sdk_gphone64_arm64', Brand: 'google' })).toBe('emulator');
    expect(
      testLabSignal('android', {
        Fingerprint: 'google/sdk_gphone_arm64/emulator_arm64:11/RSR1.240422.006/12134477:userdebug/dev-keys',
        Model: 'Android SDK built for arm64',
      }),
    ).toBe('emulator');
  });

  it('leaves real phones alone, a userdebug custom ROM and a real OnePlus 8 Pro included', () => {
    for (const constants of [
      { Fingerprint: 'google/oriole/oriole:12/SQ1D.220205.004/8151327:user/release-keys', Model: 'Pixel 6', Brand: 'google' },
      { Fingerprint: 'samsung/a33xeub/a33x:15/BP2A.250605.031.A3/A336EDXSJGZG3:user/release-keys', Model: 'SM-A336E', Brand: 'samsung' },
      { Fingerprint: 'OnePlus/OnePlus8Pro_EEA/OnePlus8Pro:13/RKQ1.211119.001/R.1:user/release-keys', Model: 'IN2023', Brand: 'OnePlus' },
      { Fingerprint: 'lineage/lineage_instantnoodlep/instantnoodlep:14/UQ1A.240205.004/1:userdebug/test-keys', Model: 'IN2025', Brand: 'OnePlus' },
      { Model: 'OnePlus8Pro', Brand: 'Other' },
      { Model: 'OnePlus8Pro' },
      { Fingerprint: 'unknown', Model: 'Pixel 6' },
      {},
    ]) {
      expect(testLabSignal('android', constants)).toBeNull();
    }
  });

  it('never tags iOS', () => {
    expect(testLabSignal('ios', { Model: 'sdk_gphone64_arm64' })).toBeNull();
  });
});

describe('testLabTags', () => {
  it('tags a Test Lab device with the signal that matched, and a real one with nothing', () => {
    expect(testLabTags('android', { Model: 'sdk_gphone64_arm64' })).toEqual({ test_lab: 'true', test_lab_signal: 'emulator' });
    expect(testLabTags('android', { Model: 'Pixel 6' })).toEqual({});
  });
});
