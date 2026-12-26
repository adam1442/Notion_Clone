import { registerAction, setActionGate } from '@/actions/registry';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { notify } from '@/state/notifications.store';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import TrustStatusWidget from './StatusWidget';
import { isTrusted, K_ENABLED, K_PATHS, K_PROMPT, K_RESTRICTED, removeTrustedPath, useTrust } from './trustCore';

const CAT = ['Security', 'Workspace Trust'];

registerSettings([
  { key: K_ENABLED, type: 'boolean', default: true, scope: 'app', title: 'Enable Workspace Trust', category: CAT, group: 'General', description: 'Ask before building, running, debugging or starting language services for a folder. Turning this off trusts every folder.' },
  { key: K_PROMPT, type: 'enum', default: 'always', scope: 'app', title: 'Ask about trust when opening a folder', category: CAT, group: 'General', enum: ['always', 'untrustedOnly', 'never'], enumLabels: { always: 'Always, until the folder is trusted', untrustedOnly: 'Only for folders I have not decided on', never: 'Never (open untrusted folders in Restricted Mode)' }, visibleWhen: (get) => get(K_ENABLED) !== false },
  { key: K_PATHS, type: 'string[]', default: [], scope: 'app', title: 'Trusted folders (one per line)', category: CAT, group: 'Advanced', description: 'Same list as above, as plain text.' },
  { key: K_RESTRICTED, type: 'string[]', default: [], scope: 'app', title: 'Folders opened in Restricted Mode', category: CAT, group: 'Advanced' },
]);
registerSettingsPage({ path: CAT, title: 'Workspace Trust', keywords: ['security', 'restricted mode', 'trusted folders', 'untrusted'], load: () => import('./TrustPage') });

/** Actions that start code: vetoed centrally (menus grey out, keys show the message). The service layer is the real guarantee. */
const NEEDS_TRUST = /^(run\.(run|rerun|project|hotReload)|profiler\.(profile\w*|attach|snapshot)|build|rebuild|clean|restore|publish|project\.publish(Window)?|nuget\.(restore|install|updatePackage|removePackage)|debug\.(start|attach|restart|runToCursor|forceRunToCursor)|tests\.(runAll|runAtCaret|runFile|runLast|rerunFailed|debugAll|debugAtCaret|discover)|ef\.(addMigration|dropDatabase|installTool|removeMigration|scaffold|script|updateDatabase|refresh)|hotReload\.(apply|restart)|terminal\.(new|openAt|split)|scratch\.run|externalTools\.rerun|xaml\.preview\.(open|restartHost|testHost))$/;
const LABEL = (id: string): string => (id.startsWith('terminal.') ? 'Terminal' : id.startsWith('debug.') ? 'Debugging' : id.startsWith('tests.') ? 'Running tests' : id.startsWith('ef.') ? 'Entity Framework tools' : id.startsWith('xaml.') ? 'XAML preview' : id.startsWith('profiler.') ? 'Profiling' : id.startsWith('scratch.') ? 'Scratch runs' : id.startsWith('externalTools.') ? 'External tools' : 'Build and run');
setActionGate((id) => (!isTrusted() && NEEDS_TRUST.test(id) ? LABEL(id) : null));

registerAction({
  id: 'trust.trustWorkspace', title: 'Trust Workspace…', category: 'File', aliases: ['restricted mode', 'workspace trust'],
  menu: { path: ['File'], order: 96, group: 'trust' },
  enabled: () => !useTrust.getState().trusted || useTrust.getState().reason === 'trusted-path',
  run: () => void import('./trustFlow').then((m) => m.trustCurrentWorkspace()),
});
registerAction({
  id: 'trust.restrictWorkspace', title: 'Switch Workspace to Restricted Mode', category: 'File', aliases: ['untrust'],
  menu: { path: ['File'], order: 97, group: 'trust' },
  enabled: () => useTrust.getState().reason === 'trusted-path',
  run: async () => {
    const t = useTrust.getState();
    if (!t.matched) return;
    const { confirmDialog } = await import('@/features/project/dialogs');
    const ok = await confirmDialog({ title: 'Switch to Restricted Mode?', message: `This removes “${t.matched}” from the trusted folders; every folder inside it becomes restricted. Programs that are already running keep running until restarted.`, confirmLabel: 'Restrict' });
    if (!ok) return;
    removeTrustedPath(t.matched);
    notify({ kind: 'info', title: 'Restricted Mode', message: 'New builds, terminals and language-server starts are blocked. Restart the app to stop programs that are already running.', timeoutMs: 6000 });
  },
});
registerAction({
  id: 'trust.manage', title: 'Manage Trusted Folders…', category: 'File', aliases: ['workspace trust settings'],
  menu: { path: ['File'], order: 98, group: 'trust' },
  run: () => void import('@/features/settings/dialogStore').then((m) => m.useSettingsDialog.getState().show(CAT)),
});

statusBarWidgets.register({
  id: 'trust', title: 'Workspace Trust', align: 'left', priority: 5,
  component: TrustStatusWidget,
});

/** Trusting an already open folder: bring the language server up without a restart of the app. */
useTrust.subscribe((s, p) => {
  if (s.trusted && !p.trusted && s.root && s.root === p.root) {
    void import('@/features/lsp/LanguageServerManager').then((m) => m.LanguageServerManager.restart()).catch(() => undefined);
  }
});
