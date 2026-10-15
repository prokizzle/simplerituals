// Generated from packages/test-lab-device/index.ts by node scripts/sync-test-lab-device.mjs. Do not edit.
/**
 * Google Play's pre-launch report runs every Android upload on Firebase Test Lab virtual devices,
 * and their errors filled the Sentry triage (GOO-1112). Nick's decision (2026-10-15): tag, don't
 * drop. Events from such a device carry `test_lab: true`, so alert rules can leave them out while
 * a real crash Test Lab finds stays visible.
 *
 * Read from JS only, so it ships as an OTA: React Native's `Platform.constants` on Android carries
 * Build.FINGERPRINT, MODEL and BRAND. Kernel, ABIs and Test Lab's own `firebase.test.lab` setting
 * need native code and are not used.
 *
 * Two signals, both seen in the triaged events:
 * - `prelaunch_build`: the robot's emulated OnePlus 8 Pro, build id QKR1.191246.002. A real
 *   OnePlus 8 Pro reports a model code such as IN2025, never `OnePlus8Pro`, and Android's build
 *   ids for it are R- and S-era. The fingerprint carries the build id after the third slash (Android
 *   CDD: BRAND/PRODUCT/DEVICE:RELEASE/ID/INCREMENTAL:TYPE/TAGS). False positives: none expected.
 * - `emulator`: Google's generic emulator images (`sdk_gphone…`), which pre-launch also uses.
 *   False positives: a developer's own Android Studio emulator, also not a real person.
 * `userdebug` alone is not used: custom ROMs on real phones ship userdebug builds.
 */
export type TestLabSignal = 'prelaunch_build' | 'emulator';

/** The Android `Platform.constants` fields read here; absent on iOS. */
export interface AndroidBuildConstants {
  Fingerprint?: string;
  Model?: string;
  Brand?: string;
}

const PRELAUNCH_BUILD_ID = 'QKR1.191246.002';
const PRELAUNCH_MODEL = 'OnePlus8Pro';
const GENERIC_EMULATOR = 'sdk_gphone';
// Slash-separated fields of Build.FINGERPRINT: BRAND/PRODUCT/DEVICE:RELEASE/ID/INCREMENTAL:TYPE/TAGS.
const FINGERPRINT_PRODUCT = 1;
const FINGERPRINT_BUILD_ID = 3;

export function testLabSignal(os: string, constants: AndroidBuildConstants): TestLabSignal | null {
  if (os !== 'android') return null;
  const fingerprint = constants.Fingerprint ?? '';
  const model = constants.Model ?? '';
  const fields = fingerprint.split('/');
  if (fields[FINGERPRINT_BUILD_ID] === PRELAUNCH_BUILD_ID) return 'prelaunch_build';
  if (model === PRELAUNCH_MODEL && (constants.Brand ?? '').toLowerCase() === 'oneplus') return 'prelaunch_build';
  if (model.startsWith(GENERIC_EMULATOR) || (fields[FINGERPRINT_PRODUCT] ?? '').startsWith(GENERIC_EMULATOR)) {
    return 'emulator';
  }
  return null;
}

/** Sentry's initial scope tags: `test_lab` and which signal matched, or none on a real device. */
export function testLabTags(os: string, constants: AndroidBuildConstants): Record<string, string> {
  const signal = testLabSignal(os, constants);
  return signal ? { test_lab: 'true', test_lab_signal: signal } : {};
}
