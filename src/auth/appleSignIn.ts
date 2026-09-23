import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { linkApple, type LinkOutcome } from '../backend/accountLinking';

export async function isAppleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  return AppleAuthentication.isAvailableAsync();
}

export async function requestAppleCredential() {
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
    nonce: hashedNonce,
  });
  if (!credential.identityToken) throw new Error('Apple sign-in returned no identity token');
  return {
    identityToken: credential.identityToken,
    authorizationCode: credential.authorizationCode,
    rawNonce,
  };
}

/**
 * Native Apple sign-in, then upgrade the anonymous account via the backend
 * facade. Apple verifies the SHA-256 hash of the nonce while the backend
 * verifies the raw value, so we send the hash to Apple and the raw nonce on.
 */
export async function signInWithApple(): Promise<LinkOutcome> {
  const credential = await requestAppleCredential();
  return linkApple(credential.identityToken, credential.rawNonce);
}
