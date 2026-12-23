import type { BuiltinPlugin } from '../host/types';

/**
 * Static catalog of built-in (Tier A) plugins. Each entry is a manifest + a lazy `load()` (dynamic `import()` of the
 * plugin's chunk) + bundled assets, so it costs nothing at startup until one of its activation events fires.
 *
 * Empty on purpose in this agent: the first entries arrive with the feature migration (Agent 04) and the GLSL
 * plugin (Agent 08). Test fixtures live in `__tests__/fixtures` and are NOT registered here.
 */
export const BUILTIN_PLUGINS: readonly BuiltinPlugin[] = [];
