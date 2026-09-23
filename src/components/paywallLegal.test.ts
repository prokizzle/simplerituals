import { describe, it, expect } from 'vitest';
import { storeAccountLabel, defaultLegalCopy } from './paywallLegal';

describe('storeAccountLabel', () => {
  it('says Apple Account on iOS, never the retired "Apple ID"', () => {
    expect(storeAccountLabel('ios')).toBe('Apple Account');
    expect(storeAccountLabel('ios')).not.toMatch(/Apple ID/);
  });

  it('names the Play account on Android', () => {
    expect(storeAccountLabel('android')).toBe('Google Play account');
  });

  it('falls back to a neutral label on any other platform', () => {
    expect(storeAccountLabel('web')).toBe('app store account');
  });
});

describe('defaultLegalCopy', () => {
  it('states a one-time purchase and never implies renewal', () => {
    const copy = defaultLegalCopy('ios');
    expect(copy).toContain('A one-time purchase');
    expect(copy).toContain('Apple Account');
    // The listing promises "It is not a subscription and it does not renew."
    expect(copy).not.toMatch(/renew|subscription|trial|per month|per year/i);
  });
});
