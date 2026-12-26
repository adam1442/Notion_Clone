import { platform } from '@/app/services';
import { useWorkspace } from '@/state/workspace.store';

/** The nearest `.csproj` above `path` (inside the workspace), or null. */
export async function findProjectFor(path: string): Promise<string | null> {
  const root = (useWorkspace.getState().root ?? '').replace(/\\/g, '/').toLowerCase();
  let dir = path.replace(/\\/g, '/');
  const fs = platform().fs;
  for (let i = 0; i < 20; i++) {
    dir = dir.slice(0, dir.lastIndexOf('/'));
    if (!dir) return null;
    const entries = await fs.readDir(dir).catch(() => []);
    const proj = entries.find((e) => e.kind === 'file' && /\.(cs|vb|fs)proj$/i.test(e.name));
    if (proj) return proj.path.replace(/\\/g, '/');
    if (root && dir.toLowerCase() === root) return null;
  }
  return null;
}
