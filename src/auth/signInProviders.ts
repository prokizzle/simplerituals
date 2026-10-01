import { Platform } from 'react-native';
import { isGoogleConfigured } from './googleConfig';

/**
 * Whether this build can offer any account sign-in at all. Apple sign-in exists
 * on iOS only; Google needs its client id for the current platform. An Android
 * build without a Google client id (the anonymous-only launch) has no provider,
 * so the sign-in entry points are hidden rather than opening an empty sheet.
 */
export const hasAnySignInProvider = Platform.OS === 'ios' || isGoogleConfigured;
