import { platform } from '@/app/services';
import { dirname, join } from '@/platform/path';

/** Version of the installed profiler component, read from the file next to it (the host is not started for this). */
export async function installedHostVersion(): Promise<string | null> {
  try {
    const exeDir = (await platform().system.info()).exeDir;
    if (!exeDir) return null;
    const bytes = await platform().fs.readBytes(join(exeDir, 'tools', 'profiler-host', 'ProfilerHost.version'));
    const version = new TextDecoder().decode(bytes).trim();
    return /^[0-9A-Za-z.+-]{1,40}$/.test(version) ? version : null;
  } catch { return null; }
}
