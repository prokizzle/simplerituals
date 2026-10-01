const production = process.env.EAS_BUILD_PROFILE === 'production';
const androidBuild = process.env.EAS_BUILD_PLATFORM === 'android';
const iosProduction = production && !androidBuild;
const androidProduction = production && androidBuild;
const errors = [];

if (iosProduction && !process.env.EXPO_PUBLIC_RC_IOS_KEY?.trim()) {
  errors.push('EXPO_PUBLIC_RC_IOS_KEY is required for iOS production builds.');
}

// The first Android binary must gate afternoon and evening: adding the key
// later by OTA would lock windows that installed users already had for free.
if (androidProduction && !process.env.EXPO_PUBLIC_RC_ANDROID_KEY?.trim()) {
  errors.push('EXPO_PUBLIC_RC_ANDROID_KEY is required for Android production builds.');
}

if (production && process.env.EXPO_PUBLIC_USE_SUPABASE === 'true') {
  errors.push('Supabase is not production-ready; EXPO_PUBLIC_USE_SUPABASE must be false.');
}

if (errors.length > 0) {
  console.error(`Production preflight failed:\n- ${errors.join('\n- ')}`);
  process.exitCode = 1;
}
