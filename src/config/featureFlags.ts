import Constants from 'expo-constants';

interface FeaturesExtra {
  packs?: boolean;
  stats?: boolean;
  tabBar?: boolean;
}

// Feature gates read from app.json `extra.features` (non-secret build config),
// mirroring src/config/links.ts. Every flag is OFF unless explicitly set to
// `true` — the same no-hardcoded-fallback / self-disable contract used by
// isRevenueCatConfigured and isGoogleConfigured. Flip a flag to true in
// app.json to restore that surface (the gated tab + its screen reappear).
const features = (Constants.expoConfig?.extra?.features ?? {}) as FeaturesExtra;

export const isPacksEnabled = features.packs === true;
export const isStatsEnabled = features.stats === true;
export const isTabBarEnabled = features.tabBar === true;
