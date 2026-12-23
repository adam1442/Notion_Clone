import { platformReady } from '@/app/services';
import { BUILTIN_PLUGINS } from '../builtin/catalog';
import { initPluginHost, type PluginHost } from '../host/pluginHost';
import { createAppEnv } from './appEnv';

let booting: Promise<PluginHost> | null = null;

/** Lazy chunk: creates the host, registers the built-in catalog and starts it. Never blocks first paint. */
export function bootPluginHost(): Promise<PluginHost> {
  booting ??= (async () => {
    const platform = await platformReady;
    const host = initPluginHost(createAppEnv(platform));
    for (const plugin of BUILTIN_PLUGINS) host.registerBuiltin(plugin);
    await host.start({ eagerStartup: true });
    return host;
  })();
  return booting;
}
