import { installFromPath, showPluginsPage } from './actions';

/** Native file drop (desktop): installs the first `.kplugin` among `paths`. Returns false when there is none. */
export async function handlePluginDrop(paths: readonly string[]): Promise<boolean> {
  const pkg = paths.find((p) => /\.kplugin$/i.test(p));
  if (!pkg) return false;
  showPluginsPage();
  await installFromPath(pkg);
  return true;
}
