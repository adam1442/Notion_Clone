/**
 * Optional features (phase 6A). Each can be switched off in Settings > Features so the product
 * stays minimal for people who do not want it. Turning a feature off hides its entry points (menus,
 * view types, buttons); data that already uses it is kept and still displayed, never deleted.
 */
export const FEATURE_KEYS = [
  'relations',
  'formulas',
  'calendar',
  'gallery',
  'timeline',
  'graph',
  'templates',
  'tabs',
  'history',
  'agenda',
  'writing',
  'math',
  'diagrams',
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type FeatureFlags = Readonly<Record<FeatureKey, boolean>>;

export const DEFAULT_FEATURES: FeatureFlags = {
  relations: true,
  formulas: true,
  calendar: true,
  gallery: true,
  timeline: true,
  graph: true,
  templates: true,
  tabs: true,
  history: true,
  agenda: true,
  writing: true,
  math: true,
  diagrams: true,
};

/** Tolerant parser: unknown keys are ignored and missing/invalid ones fall back to "on". */
export function parseFeatures(raw: unknown): FeatureFlags {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_FEATURES;
  const source = raw as Record<string, unknown>;
  const out = { ...DEFAULT_FEATURES } as Record<FeatureKey, boolean>;
  for (const key of FEATURE_KEYS) {
    const value = source[key];
    if (typeof value === 'boolean') out[key] = value;
  }
  return out;
}
