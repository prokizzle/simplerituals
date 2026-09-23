import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// No hardcoded fallback — Supabase stays disabled until both are set (the
// self-disable contract, mirroring src/revenuecat/config.ts). Static member
// access so Expo/Metro inlines the values at build time.
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// Default schema is app_simplerituals so call sites use .from('rituals') etc.
// AsyncStorage-persisted session survives cold starts; auto-refresh keeps the
// anon JWT alive.
function buildClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    db: { schema: 'app_simplerituals' },
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
}

// Schema-aware client type inferred from the configured call, so the
// app_simplerituals schema flows through without hand-writing the generics.
type AppSupabaseClient = ReturnType<typeof buildClient>;

// IMPORTANT: createClient throws 'supabaseUrl is required' when the url is empty,
// so we must NOT call it at module load — this module sits on the store's
// unconditional cold-start import chain, and the default build ships with the
// env unset. Construct the client lazily on first use instead. The client is
// only ever reached behind the useSupabaseBackend flag (which implies both env
// vars are set), so use-while-unconfigured throwing here is acceptable; IMPORT
// must stay side-effect-safe.
let client: AppSupabaseClient | null = null;

function getSupabase(): AppSupabaseClient {
  if (!client) client = buildClient();
  return client;
}

// Lazy Proxy: importing this module never touches createClient, but call sites
// keep the ergonomic `supabase.auth` / `supabase.from(...)` shape. The real
// client is built on first property access; methods are bound so `this` stays
// correct when destructured/called off the proxy.
export const supabase = new Proxy({} as AppSupabaseClient, {
  get(_target, prop, receiver) {
    const real = getSupabase();
    const value = Reflect.get(real, prop, receiver);
    return typeof value === 'function' ? value.bind(real) : value;
  },
  // Route `in` / property checks to the real client too, so the empty proxy
  // target never makes a present member look absent.
  has: (_target, prop) => Reflect.has(getSupabase(), prop),
}) as AppSupabaseClient;
