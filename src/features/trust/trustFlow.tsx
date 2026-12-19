import { Dialog } from '@/ui/Dialog';
import { dirname, isRoot } from '@/platform/path';
import { showDialog } from '@/features/project/dialogs';
import { useWorkspace } from '@/state/workspace.store';
import { notify } from '@/state/notifications.store';
import { addTrustedPath, evaluateTrust, rememberRestricted, trustConfig, trustKey } from './trustCore';

export type TrustChoice = 'trust' | 'parent' | 'restricted';

/** The parent folder offered by “Trust parent folder” (none for drive roots). */
export function trustParentOf(root: string): string | undefined {
  const parent = dirname(root);
  if (!parent || trustKey(parent) === trustKey(root) || isRoot(parent) || /^[a-z]:\/?$/i.test(parent) || parent === '/') return undefined;
  return parent;
}

const shown = (p: string): string => (/^[a-z]:/i.test(p) ? p.replace(/\//g, '\\') : p);

function TrustDialog({ root, close }: { root: string; close(v?: TrustChoice): void }) {
  const parent = trustParentOf(root);
  return (
    <Dialog
      open
      title="Trust this folder?"
      width={520}
      onClose={() => close('restricted')}
      buttons={[
        { id: 'restricted', label: 'Open in Restricted Mode', onClick: () => close('restricted') },
        ...(parent ? [{ id: 'parent', label: `Trust parent folder (${shown(parent)})`, onClick: () => close('parent') }] : []),
        { id: 'trust', label: 'Trust this folder', primary: true, onClick: () => close('trust') },
      ]}
    >
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>{shown(root)}</div>
        <div>
          Building, running, debugging, tests, terminals, the C# language server and XAML preview can execute code that comes from this folder
          (MSBuild targets, analyzers, source generators, scripts, Git hooks). Trust it only if you created it or know where it came from.
        </div>
        <div className="st-note">
          In Restricted Mode you can still read and edit files, search, use settings and look at Git history. You can change this later in
          Settings ▸ Security ▸ Workspace Trust.
        </div>
      </div>
    </Dialog>
  );
}

export async function askTrust(root: string): Promise<TrustChoice> {
  const choice = (await showDialog<TrustChoice>((close) => <TrustDialog root={root} close={close} />)) ?? 'restricted';
  if (choice === 'trust') addTrustedPath(root);
  else if (choice === 'parent') addTrustedPath(trustParentOf(root) ?? root);
  else rememberRestricted(root);
  return choice;
}

/**
 * Called by the workspace opener BEFORE anything is loaded (menus, drag & drop, command-line arguments and session
 * restore all go through it). Resolves when the decision has been stored.
 */
export async function resolveTrustForOpen(root: string): Promise<void> {
  const cfg = trustConfig();
  if (!cfg.enabled || cfg.prompt === 'never') return;
  if (evaluateTrust(root, cfg).trusted) return;
  if (cfg.prompt === 'untrustedOnly' && cfg.restricted.some((p) => trustKey(p) === trustKey(root))) return;
  await askTrust(root);
}

/** Banner / toast / menu entry: ask again for the open folder. */
export async function trustCurrentWorkspace(): Promise<void> {
  const root = useWorkspace.getState().root;
  if (!root) { notify({ kind: 'info', title: 'No folder is open', message: 'Open a folder to manage its trust.', timeoutMs: 4000 }); return; }
  const choice = await askTrust(root);
  if (choice !== 'restricted') notify({ kind: 'success', title: 'Workspace trusted', message: 'Build, run, terminals and language services are enabled.', timeoutMs: 3500 });
}
