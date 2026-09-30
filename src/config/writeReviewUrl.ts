const WRITE_REVIEW = 'action=write-review';

/**
 * The App Store product URL with `action=write-review`, which opens straight to the
 * review form (SIM-228). A URL that isn't the App Store is returned unchanged; there
 * is no equivalent parameter on Google Play.
 */
export function writeReviewUrl(storeUrl: string | null | undefined): string {
  if (!storeUrl) return '';
  if (!/^https:\/\/apps\.apple\.com\//.test(storeUrl) || storeUrl.includes(WRITE_REVIEW)) {
    return storeUrl;
  }
  return `${storeUrl}${storeUrl.includes('?') ? '&' : '?'}${WRITE_REVIEW}`;
}
