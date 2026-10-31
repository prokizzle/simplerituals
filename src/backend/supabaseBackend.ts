// The facades' only way to the Supabase implementation (SIM-210, decision 033).
//
// `process.env.NODE_ENV` is inlined at build time, and Metro folds the constant condition before
// it collects dependencies, so a production bundle never sees the import below: supabase-js and
// src/supabase stay out of the release bundle. The guard must be written here, inline. The
// `useSupabaseBackend` constant from flags.ts is not folded across modules, which is why the tree
// shipped while the flag was off. The flag already implies a non-production build, so the
// rejection is a backstop, never a path a release build takes.
export type SupabaseBackend = typeof import('./supabaseModules');

export function loadSupabaseBackend(): Promise<SupabaseBackend> {
  return process.env.NODE_ENV !== 'production'
    ? import('./supabaseModules')
    : Promise.reject(new Error('The Supabase backend is not in release builds'));
}
