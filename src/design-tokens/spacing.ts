// Spacing + radius tokens matching v2 design handoff

export const Spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  feedListCardHorizontalInset: 22,
  tabBarContentClearance: 32,
} as const;

/**
 * Corner radii (SIM-197): the only sizes components use. xs for small tiles and badges, sm for
 * inputs and buttons, md for list rows and inner cards, lg for cards and the feed surface, xl for
 * sheet tops. `pill` makes anything fully round, a capsule or a circle: React Native caps a radius
 * at half the shorter side. A screen uses at most three of the five corner sizes.
 */
const RADIUS_LG = 20;

export const Radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: RADIUS_LG,
  xl: 28,
  pill: 999,
  feedListSurfaceTop: RADIUS_LG,
} as const;

export const HitTarget = {
  min: 44,
  tabBar: 45,
} as const;
