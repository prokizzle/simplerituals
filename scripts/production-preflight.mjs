const production = process.env.EAS_BUILD_PROFILE === 'production';
const iosProduction = production && process.env.EAS_BUILD_PLATFORM !== 'android';
const errors = [];

if (iosProduction && !process.env.EXPO_PUBLIC_RC_IOS_KEY?.trim()) {
  errors.push('EXPO_PUBLIC_RC_IOS_KEY is required for iOS production builds.');
}

if (production && process.env.EXPO_PUBLIC_USE_SUPABASE === 'true') {
  errors.push('Supabase is not production-ready; EXPO_PUBLIC_USE_SUPABASE must be false.');
}

if (errors.length > 0) {
  console.error(`Production preflight failed:\n- ${errors.join('\n- ')}`);
  process.exitCode = 1;
}
