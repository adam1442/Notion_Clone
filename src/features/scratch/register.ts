import { adopter } from '@/core/registrationScope';
import { registerAction } from '@/actions/registry';
import { platformReady } from '@/app/services';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import type { SettingDefinition } from '@/features/settings/types';
import { toolWindows } from '@/shell/toolWindows';
import { registerDocBar } from '@/features/editor/ui/docBars';
import { EditorService } from '@/features/editor/service/EditorService';
import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { basename } from '@/platform/path';
import type { SearchProvider, SearchResult } from '@/features/search/types';
import { kindInfo, kindOfName } from './kinds';
import { isScratchPath, scratchRoot, useScratches, refreshScratches } from './store';
import { ScratchBar, insertHeader, newScratchFlow, promoteFlow } from './ScratchUi';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.scratch` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /** Runnable scratch files (agent 27). */
  const CAT = ['Tools', 'Scratch Files'];
  const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });
  registerSettings([
    d('scratch.strategy', 'enum', 'auto', 'Run strategy for C# scratch files', { enum: ['auto', 'A', 'B'], enumLabels: { auto: 'Auto (B when “dotnet run file.cs” is verified, else A)', A: 'A — generated project in data/cache/scratch', B: 'B — dotnet run file.cs (SDK 10+, honours #: directives)' }, description: 'Support for B is detected at runtime (dotnet --version and a probe program), never assumed.', group: 'Running', order: 1 }),
    d('scratch.targetFramework', 'string', '', 'Target framework for strategy A', { description: 'Empty = net<major>.0 of the highest installed SDK.', group: 'Running', order: 2 }),
    d('scratch.lowMemory', 'boolean', true, 'Low-memory build flags', { description: '--disable-build-servers and UseSharedCompilation=false so no build servers stay resident.', group: 'Running', order: 3 }),
    d('scratch.utf8Console', 'boolean', true, 'UTF-8 console output (strategy A)', { description: 'Adds a module initializer that sets Console.OutputEncoding to UTF-8 so Persian text prints correctly.', group: 'Running', order: 4 }),
    d('scratch.showConsole', 'boolean', true, 'Show the Scratch Console when a scratch runs', { group: 'Running', order: 5 }),
    d('scratch.cacheMaxProjects', 'number', 20, 'Keep at most this many generated projects', { min: 2, max: 200, step: 1, group: 'Cleanup', order: 6 }),
    d('scratch.cacheMaxMb', 'number', 300, 'Generated projects size limit', { min: 20, max: 4096, step: 10, unit: 'MB', description: 'Least recently used project folders are deleted after each run.', group: 'Cleanup', order: 7 }),
  ]);
  registerSettingsPage({ path: CAT, title: 'Scratch Files', keywords: ['scratch', 'run', 'dotnet run', 'file-based', 'csx', 'playground'] });
  toolWindows.register({ id: 'scratchConsole', category: 'Run & Debug', defaultVisible: false, description: 'Output of scratch files.', title: 'Scratch Console', icon: 'terminal', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 240, component: () => import('./ScratchUi') });
  registerDocBar('scratch', ScratchBar);

  const KEYS = { rider: ['Ctrl+Alt+Shift+Insert'], vs: ['Ctrl+Alt+Shift+Insert'], vscode: ['Ctrl+Alt+Shift+Insert'] };
  const RUN_KEYS = { rider: ['Ctrl+Shift+F10'], vs: ['Ctrl+Shift+F10'], vscode: ['Ctrl+Shift+F10'] };
  const activeScratch = (): string | null => { const p = EditorService.activePath; return p && isScratchPath(p) ? p : null; };

  registerAction({ id: 'scratch.new', title: 'New Scratch File…', category: 'File', icon: 'code', keys: KEYS, aliases: ['scratch', 'playground', 'new scratch'], menu: { path: ['File', 'New'], order: 50, group: 'scratch' }, run: () => newScratchFlow() });
  registerAction({ id: 'scratch.newProgram', title: 'New Runnable C# Scratch', category: 'File', aliases: ['scratch program', 'c# script'], run: () => newScratchFlow('program') });
  registerAction({ id: 'scratch.run', title: 'Run Scratch', category: 'Run', icon: 'run', keys: RUN_KEYS, aliases: ['run scratch file', 'dotnet run scratch'], menu: { path: ['Run'], order: 30, group: 'scratch' },
    run: async () => {
      const p = activeScratch();
      if (!p || !kindInfo(kindOfName(p)).runnable) return void notify({ kind: 'info', title: 'Not a runnable scratch', message: 'Open a C# scratch file (File ▸ New ▸ Scratch File ▸ C# Program).', timeoutMs: 3500 });
      await (await import('./runner')).runScratch(p);
    } });
  registerAction({ id: 'scratch.stop', title: 'Stop Scratch', category: 'Run', icon: 'stop', menu: { path: ['Run'], order: 31, group: 'scratch' }, run: async () => { await (await import('./runner')).stopScratch(); } });
  registerAction({ id: 'scratch.insertHeader', title: 'Scratch: Insert Header (#:package / #:property)', category: 'Edit', run: async () => { const p = activeScratch(); if (p) await insertHeader(p); } });
  registerAction({ id: 'scratch.promote', title: 'Promote Scratch to Project File…', category: 'File', run: async () => { const p = activeScratch(); if (p) await promoteFlow(p); } });
  registerAction({ id: 'scratch.showConsole', title: 'Show Scratch Console', category: 'View', run: async () => { (await import('@/state/layout.store')).useLayout.getState().showToolWindow('scratchConsole'); } });
  registerAction({ id: 'scratch.reveal', title: 'Reveal Scratches Folder', category: 'File', run: async () => { await platform().system.revealInOsExplorer(await scratchRoot()); } });
  registerAction({ id: 'scratch.clearCache', title: 'Clean Up Scratch Build Cache', category: 'Tools', menu: { path: ['Tools', 'Scratch Files'], order: 2, group: 'scratch' },
    run: async () => { await (await import('./runner')).clearScratchCache(); notify({ kind: 'success', title: 'Scratch build cache cleared', timeoutMs: 2500 }); } });
  registerAction({ id: 'scratch.checkFileBased', title: 'Check “dotnet run file.cs” Support', category: 'Tools', aliases: ['file-based apps', 'strategy b'], menu: { path: ['Tools', 'Scratch Files'], order: 1, group: 'scratch' },
    run: async () => { notify({ kind: 'info', title: 'Probing the SDK…', message: 'Runs a tiny file-based program once (can take a minute).', timeoutMs: 3000 }); const r = await (await import('./runner')).fileBasedSupported(true); notify({ kind: r.ok ? 'success' : 'warning', title: r.ok ? 'File-based apps are supported (strategy B)' : 'Strategy B is not available (A is used)', message: r.reason }); } });

  /** Search Everywhere: “Scratch: name”. */
  const provider: SearchProvider = {
    id: 'scratches', tab: 'actions', label: 'Scratches',
    async search(query, signal, onBatch) {
      const q = query.trim().toLowerCase();
      if (q.length < 2) { onBatch([]); return; }
      if (!useScratches.getState().loaded) await refreshScratches();
      const out: SearchResult[] = [];
      for (const i of useScratches.getState().items) {
        if (signal.aborted) return;
        const at = i.name.toLowerCase().indexOf(q.replace(/^scratch:\s*/, ''));
        if (at < 0 && !'scratch'.startsWith(q)) continue;
        out.push({ id: `scratch:${i.path}`, kind: 'goto', title: `Scratch: ${i.name}`, detail: kindInfo(i.kind).label, icon: 'code', score: 35 - Math.max(0, at), group: 'Scratches', path: i.path, run: () => { void import('@/features/search/popupStore').then((m) => m.closePopup()); void EditorService.openFile(i.path); } });
        if (out.length >= 15) break;
      }
      onBatch(out);
    },
  };
  const adopt = adopter();
  void import('@/features/search/controller').then(({ registerSearchProvider }) => { adopt(registerSearchProvider('scratches', provider)); });

  /** The scratch root is resolved after the platform is ready (idle, one mkdir); the completion provider only loads when a scratch is opened. */
  void platformReady.then(() => setTimeout(() => void scratchRoot().catch(() => undefined), 1500));
  EditorService.onDidOpen(({ path }) => {
    if (isScratchPath(path) && /\.cs$/i.test(basename(path))) {
      void import('./directives').then((m) => {
        adopt({ dispose: () => m.disposeDirectiveCompletion() });
        return m.installDirectiveCompletion();
      });
    }
  });
}
