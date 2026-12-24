import { DisposableStore } from '@/core/disposable';
import { createLogger } from '@/core/log';
import type { PluginContext } from '../api/types';
import { BUILTIN_PLUGINS } from './catalog';

const log = createLogger('plugins');

/**
 * Last-resort path when the plugin host itself cannot start (e.g. unreadable plugin state): the built-in features
 * only need `ctx.subscriptions`, so they can run without the host. There is no enable/disable in that mode.
 */
export async function activateBuiltinsWithoutHost(): Promise<void> {
  for (const plugin of BUILTIN_PLUGINS) {
    // New features built on the full plugin context (not migrated `register.ts` modules) need the host.
    if ((plugin.manifest as { id: string }).id === 'kekenik.glsl-shader-tools') continue;
    try {
      const loaded = await plugin.load();
      const mod = 'default' in loaded ? loaded.default : loaded;
      await mod.activate({ subscriptions: new DisposableStore() } as unknown as PluginContext<unknown>);
    } catch (e) {
      log.error(`built-in feature failed without host: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
