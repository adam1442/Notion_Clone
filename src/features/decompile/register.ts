import { registerAction } from '@/actions/registry';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { registerDocBar } from '@/features/editor/ui/docBars';
import { registerEditorMenuContributor } from '@/features/editor/monaco/editorMenu';
import { registerExplorerMenuContributor } from '@/features/explorer/menus';
import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { getSetting } from '@/features/settings/api';
import { EditorService } from '@/features/editor/service/EditorService';
import { loadMonaco } from '@/features/editor/monaco/loader';
import { DECOMPILE_DEFINITIONS } from './settings';
import { DecompiledBar } from './DecompiledBar';
import { getVirtualMeta } from './virtualDocs';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.decompile` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  /** Decompiler integration (agent 27). Heavy modules (ilspy, dialogs, assemblies) are imported on first use. */
  registerSettings(DECOMPILE_DEFINITIONS);
  registerSettingsPage({ path: ['Tools', 'Decompiler'], title: 'Decompiler', keywords: ['ilspy', 'ilspycmd', 'decompile', 'metadata', 'go to definition', 'library source'] });
  registerDocBar('decompiled', DecompiledBar);

  const dialogs = (): Promise<typeof import('./DecompileDialogs')> => import('./DecompileDialogs');
  const MENU = ['Tools', 'Decompiler'];

  registerAction({ id: 'decompile.type', title: 'Decompile Type…', category: 'Tools', icon: 'search', aliases: ['ilspy', 'decompile class', 'view library source'], menu: { path: MENU, order: 1, group: 'decompile' },
    run: async () => { await (await dialogs()).showDecompileDialog({ mode: 'type', dlls: await projectDlls() }); } });
  registerAction({ id: 'decompile.assembly', title: 'Decompile Assembly…', category: 'Tools', aliases: ['ilspy', 'export decompiled project', 'dll', 'exe'], menu: { path: MENU, order: 2, group: 'decompile' },
    run: async () => {
      const dll = await platform().dialog.pickFile({ title: 'Select assembly to decompile', filters: [{ name: '.NET assemblies', extensions: ['dll', 'exe'] }] });
      if (dll) await (await dialogs()).showDecompileDialog({ mode: 'assembly', initialDll: dll });
    } });
  registerAction({ id: 'decompile.goToDefinition', title: 'Go to Definition (Decompile with ILSpy)', category: 'Navigate', aliases: ['go to library source', 'decompile symbol'], menu: { path: ['Navigate'], order: 40, group: 'decompile' }, when: 'editorFocus',
    run: async () => {
      const ed = EditorService.activeEditor; const model = ed?.getModel(); const pos = ed?.getPosition();
      if (!ed || !model || !pos) return;
      const [{ resolveWithIlspy }, { openVirtualDoc }, monaco] = await Promise.all([import('./fallback'), import('./virtualDocs'), loadMonaco()]);
      notify({ kind: 'info', title: 'Resolving symbol…', timeoutMs: 1500 });
      const hit = await resolveWithIlspy(monaco, model, pos);
      if (!hit) return void notify({ kind: 'warning', title: 'No library source found', message: 'The symbol could not be mapped to an assembly (see docs/DECOMPILE.md for limits).', timeoutMs: 4000 });
      const { getUriDoc } = await import('./metadata');
      const d = getUriDoc(hit.uri);
      if (d) await openVirtualDoc(d.meta, { text: d.text, line: hit.line });
    } });
  registerAction({ id: 'decompile.install', title: 'Install ILSpy Command-Line Tool', category: 'Tools', aliases: ['ilspycmd', 'dotnet tool install'], menu: { path: MENU, order: 10, group: 'tool' }, run: async () => { await (await dialogs()).showInstallDialog('install'); } });
  registerAction({ id: 'decompile.update', title: 'Update ILSpy Command-Line Tool', category: 'Tools', menu: { path: MENU, order: 11, group: 'tool' }, run: async () => { await (await dialogs()).showInstallDialog('update'); } });
  registerAction({ id: 'decompile.cancel', title: 'Cancel Running Decompilation', category: 'Tools', menu: { path: MENU, order: 12, group: 'tool' }, run: async () => { await (await import('./ilspy')).cancelIlspy(); } });
  registerAction({ id: 'decompile.clearCache', title: 'Clear Decompiled Source Cache', category: 'Tools', menu: { path: MENU, order: 13, group: 'tool' },
    run: async () => { const c = await import('./cache'); const n = await c.cacheSize().catch(() => 0); await c.clearCache(); notify({ kind: 'success', title: 'Decompiled cache cleared', message: `${(n / 1048576).toFixed(1)} MB freed`, timeoutMs: 3000 }); } });
  registerAction({ id: 'decompile.openInIlspy', title: 'Open in ILSpy', category: 'Tools', aliases: ['ilspy gui'], menu: { path: MENU, order: 3, group: 'decompile' },
    run: async () => {
      const gui = getSetting<string>('decompile.ilspyGuiPath').trim();
      if (!gui) return void notify({ kind: 'info', title: 'ILSpy GUI is not configured', message: 'Set Settings ▸ Tools ▸ Decompiler ▸ ILSpy (GUI) executable.', timeoutMs: 4000 });
      const active = EditorService.activePath;
      const dll = (active ? getVirtualMeta(active)?.assembly : undefined) ?? (await platform().dialog.pickFile({ title: 'Assembly to open in ILSpy', filters: [{ name: '.NET assemblies', extensions: ['dll', 'exe'] }] }));
      if (dll) await platform().process.spawn({ command: gui, args: [dll], killTreeOnExit: false });
    } });

  /** Reference DLLs of the first project (for the “Decompile Type…” picker). Empty when no project / msbuild is unavailable. */
  async function projectDlls(): Promise<string[]> {
    try {
      const { useProjects } = await import('@/features/project/projectStore');
      const first = Object.values(useProjects.getState().models)[0];
      if (!first) return [];
      const { referencePaths, implementationFor } = await import('./assemblies');
      const refs = (await referencePaths(first.path)).refs.slice(0, 400);
      const out: string[] = [];
      for (const r of refs) out.push(await implementationFor(r.path));
      return Array.from(new Set(out));
    } catch { return []; }
  }

  registerEditorMenuContributor(() => [{ id: 'decompile.gd', label: 'Go to Definition (ILSpy)', run: () => void import('@/actions/registry').then((m) => m.executeAction('decompile.goToDefinition')) }]);

  registerExplorerMenuContributor('decompile', (nodes) => {
    const n = nodes[0];
    if (!n || nodes.length !== 1) return [];
    if (n.kind === 'file' && n.path && /\.(dll|exe)$/i.test(n.path)) return [{ id: 'dc:file', label: 'Decompile…', run: () => void dialogs().then((m) => m.showDecompileDialog({ mode: 'assembly', initialDll: n.path })) }];
    if (n.kind === 'package' && n.data?.packageId) {
      return [{ id: 'dc:pkg', label: 'Decompile…', run: () => void (async () => {
        const { packageDlls } = await import('./assemblies');
        const dlls = await packageDlls(String(n.data?.packageId), String(n.data?.version ?? ''));
        if (!dlls.length) return void notify({ kind: 'warning', title: 'Package assemblies not found', message: 'Restore the project first (the package must exist in the NuGet cache).', timeoutMs: 5000 });
        await (await dialogs()).showDecompileDialog({ mode: 'assembly', dlls });
      })() }];
    }
    return [];
  });
}
