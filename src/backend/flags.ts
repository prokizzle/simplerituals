// Supabase remains available for development parity work, but release bundles
// stay on Firebase until account migration/deletion reaches feature parity.
export const useSupabaseBackend =
  process.env.NODE_ENV !== 'production'
  && process.env.EXPO_PUBLIC_USE_SUPABASE === 'true';
