import { platform } from '@/app/services';
import { join } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import { ProfilerError } from '../host/client';
import { workspaceKeyOf } from '../model/targets';
import type { Paths } from './recorder';

let cached: { root: string; paths: Paths } | null = null;

/** `<data>/profiler` and the workspace key of the open folder. */
export async function getPaths(): Promise<Paths> {
  const root = useWorkspace.getState().root;
  if (!root) throw new ProfilerError('E_NO_WORKSPACE', 'No folder is open.');
  if (cached?.root === root) return cached.paths;
  const info = await platform().system.info();
  const paths = { sessionsDir: join(info.appDataDir, 'profiler'), workspaceKey: await workspaceKeyOf(root) };
  cached = { root, paths };
  return paths;
}

export const resetPathsCache = (): void => { cached = null; };
