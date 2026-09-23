import { useEffect, useRef } from 'react';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { googleClientIds } from './googleConfig';
import { linkGoogle, type LinkOutcome } from '../backend/accountLinking';

// Completes the auth session if the app was opened via the OAuth redirect.
WebBrowser.maybeCompleteAuthSession();

interface GoogleSignIn {
  promptGoogle: () => void;
  ready: boolean;
}

export function useGoogleIdToken(
  onToken: (idToken: string) => void,
  onError: (error: unknown) => void,
): GoogleSignIn {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest(googleClientIds);
  const handled = useRef<unknown>(null);

  useEffect(() => {
    if (!response || handled.current === response) return;
    handled.current = response;
    if (response.type === 'success') {
      const idToken = response.params?.id_token ?? response.authentication?.idToken;
      if (idToken) onToken(idToken);
      else onError(new Error('Google sign-in returned no id token'));
    } else if (response.type === 'error') {
      onError(response.error ?? new Error('Google sign-in failed'));
    } else {
      onError({ code: 'ERR_REQUEST_CANCELED' });
    }
  }, [response, onToken, onError]);

  return {
    ready: Boolean(request),
    promptGoogle: () => { promptAsync().catch(onError); },
  };
}

/**
 * Google sign-in via expo-auth-session, then upgrade the anonymous account.
 * The hook owns the OAuth request; the consumer calls promptGoogle() and the
 * id token is linked when the response resolves.
 */
export function useGoogleSignIn(
  onResult: (outcome: LinkOutcome) => void,
  onError: (error: unknown) => void,
): GoogleSignIn {
  return useGoogleIdToken(
    (idToken) => { linkGoogle(idToken).then(onResult).catch(onError); },
    onError,
  );
}
