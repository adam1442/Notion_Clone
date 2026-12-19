import { platform } from '@/app/services';
import { normalizeKey } from '@/platform/path';

/**
 * No workspace-trust feature exists in this code base yet (D-25B-4), so loading project assemblies is gated by an explicit one-time
 * confirmation stored per workspace (KeyValueStore). If a trust service appears later, replace `isAssemblyTrusted` only.
 */
const key = (root: string): string => `xaml.preview.assemblyTrust:${normalizeKey(root)}`;

export async function isAssemblyTrusted(root: string): Promise<boolean> {
  try {
    return (await platform().store.get<boolean>(key(root))) === true;
  } catch {
    return false;
  }
}

export async function confirmAssemblyTrust(root: string): Promise<boolean> {
  if (await isAssemblyTrusted(root)) return true;
  const { confirmBox } = await import('@/features/resx/resxDialogs');
  const ok = await confirmBox(
    'Load project assemblies in the XAML preview?',
    'Loading project assemblies runs project code in the preview process (static constructors, d:DesignInstance view-model constructors). Only continue for code you trust. This choice is remembered for this workspace.',
    'Load and run',
  );
  if (ok) await platform().store.set(key(root), true);
  return ok;
}

export async function revokeAssemblyTrust(root: string): Promise<void> {
  await platform().store.delete(key(root));
}
