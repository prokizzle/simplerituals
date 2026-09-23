import {
  reauthenticateWithCredential,
  type User,
} from 'firebase/auth';
import { requestAppleCredential } from '../auth/appleSignIn';
import { appleCredential, googleCredential } from './accountLinking';

export type AccountProvider = 'anonymous' | 'apple' | 'google';
export type DeletionStage =
  | 'reauthenticating'
  | 'revoking'
  | 'deleting-data'
  | 'deleting-auth'
  | 'clearing-local'
  | 'succeeded'
  | 'failed';

export function accountProvider(user: User): AccountProvider {
  if (user.isAnonymous) return 'anonymous';
  if (user.providerData.some(({ providerId }) => providerId === 'apple.com')) return 'apple';
  if (user.providerData.some(({ providerId }) => providerId === 'google.com')) return 'google';
  throw new Error('This sign-in provider is not supported for account deletion');
}

interface AccountDeletionSteps {
  user: User;
  googleIdToken?: string;
  revokeApple?: (authorizationCode: string, user: User) => Promise<void>;
  deleteData: (uid: string) => Promise<void>;
  deleteAuthUser: (user: User) => Promise<void>;
  clearLocalData: () => Promise<void>;
  onStage?: (stage: DeletionStage) => void;
}

async function reauthenticate(
  steps: AccountDeletionSteps,
  provider: AccountProvider,
): Promise<void> {
  if (provider === 'anonymous') return;
  steps.onStage?.('reauthenticating');
  if (provider === 'google') {
    if (!steps.googleIdToken) throw new Error('Google reauthentication is required');
    await reauthenticateWithCredential(steps.user, googleCredential(steps.googleIdToken));
    return;
  }
  const revokeApple = steps.revokeApple;
  if (!revokeApple) throw new Error('Apple token revocation is unavailable');
  const credential = await requestAppleCredential();
  if (!credential.authorizationCode) throw new Error('Apple returned no authorization code');
  await reauthenticateWithCredential(
    steps.user,
    appleCredential(credential.identityToken, credential.rawNonce),
  );
  steps.onStage?.('revoking');
  await revokeApple(credential.authorizationCode, steps.user);
}

export async function runAccountDeletion(steps: AccountDeletionSteps): Promise<void> {
  try {
    await reauthenticate(steps, accountProvider(steps.user));
    steps.onStage?.('deleting-data');
    await steps.deleteData(steps.user.uid);
    steps.onStage?.('deleting-auth');
    await steps.deleteAuthUser(steps.user);
    steps.onStage?.('clearing-local');
    await steps.clearLocalData();
    steps.onStage?.('succeeded');
  } catch (error) {
    steps.onStage?.('failed');
    throw error;
  }
}
