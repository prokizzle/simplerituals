import { describe, expect, it } from 'vitest';
import { writeReviewUrl } from './writeReviewUrl';

describe('writeReviewUrl', () => {
  it('adds the write-review action to an App Store product URL', () => {
    expect(writeReviewUrl('https://apps.apple.com/us/app/simplerituals/id6762166301'))
      .toBe('https://apps.apple.com/us/app/simplerituals/id6762166301?action=write-review');
  });

  it('keeps an existing query and does not add the action twice', () => {
    expect(writeReviewUrl('https://apps.apple.com/app/id1?mt=8')).toBe('https://apps.apple.com/app/id1?mt=8&action=write-review');
    expect(writeReviewUrl('https://apps.apple.com/app/id1?action=write-review')).toBe('https://apps.apple.com/app/id1?action=write-review');
  });

  it('leaves a non-App Store URL alone', () => {
    expect(writeReviewUrl('https://play.google.com/store/apps/details?id=x')).toBe('https://play.google.com/store/apps/details?id=x');
  });

  it('returns an empty string when there is no URL', () => {
    expect(writeReviewUrl(null)).toBe('');
  });
});
