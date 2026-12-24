import { runInScope } from '@/core/registrationScope';
import type { PluginContext } from '../api/types';

/** The shape every migrated feature exposes (`features/<name>/register.ts`). */
export interface FeatureRegistration {
  register(): void;
}

/**
 * Builds the `activate(ctx)` of a built-in plugin from a lazily imported feature module: the feature's `register()`
 * runs inside a registration scope whose store is `ctx.subscriptions`, so every action, tool window, status widget,
 * setting, listener … the feature registers is released when the host deactivates the plugin.
 */
export function activateFeature(load: () => Promise<FeatureRegistration>): (ctx: PluginContext) => Promise<void> {
  return async (ctx) => {
    const feature = await load();
    runInScope(ctx.subscriptions, () => feature.register());
  };
}
