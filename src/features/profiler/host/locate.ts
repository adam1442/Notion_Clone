import { platform } from '@/app/services';
import { dirname, join } from '@/platform/path';

export interface HostCommand { command: string; args: string[]; path: string }

export interface LocateOptions {
  settingPath: string;
  exeDir: string | undefined;
  /** Development builds may use the host from the repository's build output. */
  dev: boolean;
  exists(path: string): Promise<boolean>;
}

const commandFor = (path: string): HostCommand =>
  /\.dll$/i.test(path) ? { command: 'dotnet', args: [path, 'serve'], path } : { command: path, args: ['serve'], path };

/** setting → <exeDir>/tools/profiler-host/ProfilerHost.exe → dev build output → null. */
export async function findHost(o: LocateOptions): Promise<HostCommand | null> {
  const candidates: string[] = [];
  const custom = o.settingPath.trim().replace(/\\/g, '/');
  if (custom) candidates.push(custom);
  if (o.exeDir) {
    candidates.push(join(o.exeDir, 'tools', 'profiler-host', 'ProfilerHost.exe'));
    if (o.dev) {
      const repo = dirname(dirname(dirname(o.exeDir))); // <repo>/src-tauri/target/<profile>
      for (const cfg of ['Debug', 'Release']) candidates.push(join(repo, 'tools', 'ProfilerHost', 'bin', cfg, 'net10.0', 'ProfilerHost.exe'));
    }
  }
  for (const c of candidates) if (await o.exists(c)) return commandFor(c);
  return null;
}

export async function locateHost(settingPath: string): Promise<HostCommand | null> {
  let exeDir: string | undefined;
  try { exeDir = (await platform().system.info()).exeDir; } catch { /* no system info */ }
  return findHost({
    settingPath,
    exeDir,
    dev: import.meta.env.DEV,
    exists: async (p) => { try { return (await platform().fs.stat(p)) !== null; } catch { return false; } },
  });
}
