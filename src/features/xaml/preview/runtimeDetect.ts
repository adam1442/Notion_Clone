import { platform } from '@/app/services';
import { highestMajor, parseDesktopRuntimes, type DesktopRuntime } from './runtimeCheck';

let cache: { at: number; list: DesktopRuntime[] | null } | null = null;
const TTL = 5 * 60_000;

/** `dotnet --list-runtimes` through the process service (PATH first, then the default install folder). null = could not be determined. */
export async function detectDesktopRuntimes(force = false): Promise<DesktopRuntime[] | null> {
  if (!force && cache && Date.now() - cache.at < TTL) return cache.list;
  if (!platform().system.capabilities.nativeFs) return null;
  let list: DesktopRuntime[] | null = null;
  for (const command of ['dotnet', 'C:\\Program Files\\dotnet\\dotnet.exe']) {
    try {
      const r = await platform().process.run({ command, args: ['--list-runtimes'], timeoutMs: 8000 });
      if (r.code === 0) {
        list = parseDesktopRuntimes(r.stdout);
        break;
      }
    } catch {
      /* try the next location */
    }
  }
  cache = { at: Date.now(), list };
  return list;
}

export async function highestDesktopMajor(): Promise<number | undefined> {
  return highestMajor(await detectDesktopRuntimes());
}
