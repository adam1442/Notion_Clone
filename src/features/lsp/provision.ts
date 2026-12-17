import type { Platform } from '@/platform/types';
import { patchServerStatus } from './stores/statusStore';
import type { ServerProfile } from './profiles';
import type { LspSettings } from './settings';
import { installServer, SERVER_NAMES } from './provisioning/install';
import { offerInstall } from './provisioning/prompts';

export { maxSdkMajor } from './provisioning/runtime';

/**
 * Desktop only (platform.lsp.provisioner exists): returns the path of the language server installed in the portable
 * `data/tools/` folder, downloading it first when needed. Returns undefined when nothing has to change (browser preview,
 * demo server, or the user configured an explicit path).
 * Throws with a human-readable message when the server cannot be provided (shown as the server status). When the
 * download is off or fails, the user is offered the install / a folder selection (see provisioning/prompts.ts).
 */
export async function provisionServer(
  platform: Platform,
  profile: ServerProfile,
  settings: LspSettings,
  dotnetPath: string | undefined,
  sdkAvailable: boolean,
  onInstalled: () => void,
): Promise<string | undefined> {
  const prov = platform.lsp.provisioner;
  if (!prov || profile.transportKind !== 'native' || profile.id === 'demo') return undefined;
  const id = profile.id;
  if (id === 'roslyn' ? settings.roslynPath : settings.csharpLsPath) return undefined;
  const st = await prov.status(id);
  if (st.state === 'ready' && st.path) return st.path;
  if (!settings.autoInstall) {
    offerInstall(id, `${profile.displayName} is not installed.`, onInstalled, sdkAvailable);
    throw new Error(`${profile.displayName} is not installed. Install it from Settings ▸ Language Servers, or set its path manually.`);
  }
  patchServerStatus({ state: 'starting', progressMessage: `Preparing ${profile.displayName}…` });
  try {
    const r = await installServer(platform, id, { dotnetPath, onProgress: (text) => patchServerStatus({ state: 'starting', progressMessage: text }) });
    return r.path;
  } catch (e) {
    if (id === 'roslyn') offerInstall(id, `${SERVER_NAMES.roslyn} could not be downloaded.`, onInstalled, sdkAvailable);
    throw e;
  } finally {
    patchServerStatus({ progressMessage: undefined });
  }
}
