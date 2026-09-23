import { Platform } from 'react-native';

// Google OAuth client IDs from the Firebase / Google Cloud console, supplied via
// EXPO_PUBLIC_* env vars (app config). There are intentionally NO fallback
// values: Google sign-in stays disabled until these are configured rather than
// failing at runtime with a fake client id.
export const googleClientIds = {
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
};

export const isGoogleConfigured = Boolean(Platform.select({
  ios: googleClientIds.iosClientId,
  android: googleClientIds.androidClientId,
  default: googleClientIds.webClientId,
}));
