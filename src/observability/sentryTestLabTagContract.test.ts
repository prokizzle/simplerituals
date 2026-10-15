/// <reference types="node" />
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Google Play's pre-launch devices are tagged at Sentry.init (GOO-1112). The detection is covered in
 * testLabDevice.test.ts; this holds the wiring in App.tsx. Static, as sentryPrivacyContract.test.ts is.
 */
const APP = path.join(__dirname, '../../App.tsx');

describe('Sentry Test Lab tag', () => {
  it('sets the tags on the scope right after init, from Platform.constants', () => {
    const source = readFileSync(APP, 'utf8');
    const init = source.indexOf('Sentry.init(');
    const tagged = source.indexOf('Sentry.setTags(testLabTags(Platform.OS, Platform.constants as AndroidBuildConstants));');
    expect(init).toBeGreaterThan(-1);
    expect(tagged).toBeGreaterThan(init);
  });
});
