// Gate for Supabase Manual Linking. "Enable Manual Linking" is a Supabase
// dashboard auth toggle (Auth → Sign In / Providers → Manual Linking) that the
// client cannot read, so we mirror the env self-disable contract used by
// isRevenueCatConfigured: strict === 'true', no hardcoded fallback, default OFF.
// Until the owner flips it (env + dashboard), the Supabase Apple/Google link
// path self-disables so linkIdentity is never attempted while it would 422.
export const isLinkingEnabled = process.env.EXPO_PUBLIC_SUPABASE_MANUAL_LINKING === 'true';
