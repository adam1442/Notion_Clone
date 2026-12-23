import { registerAction, shortcutOf } from '@/actions/registry';
import { EditorService } from '@/features/editor/service/EditorService';
import { registerEditorMenuContributor } from '@/features/editor/monaco/editorMenu';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { menuSeparator } from '@/ui/menuStore';
import { setFontLoader } from '../service/fontIndex';
import { PREVIEW_DEFINITIONS, pvAutoOpen } from './settings';
import { useSplitPreview } from './split';

/**
 * XAML Preview (agent 25B). Eager part: descriptors only. The controller, host client, canvas and dialogs are loaded when the tool window
 * (or the split pane) is first shown; the host process starts with the first render and stops when the preview has been hidden for a while.
 */
const TOOL_ID = 'xamlPreview';
const isXaml = (p: string | null | undefined): p is string => !!p && /\.xaml$/i.test(p);
const show = (): void => useLayout.getState().showToolWindow(TOOL_ID);
const KEYS = { rider: ['Ctrl+Alt+P'], vs: ['Ctrl+Alt+Shift+V'], vscode: ['Ctrl+Alt+P'] };
const rt = (): Promise<typeof import('./runtime')> => import('./runtime');
const active = (): string | null => { const p = EditorService.activePath; return isXaml(p) ? p : null; };

registerSettings(PREVIEW_DEFINITIONS);
// installed fonts for completion/hover/diagnostics: loaded lazily the first time someone asks (service/fontIndex.ts → kickFontLoader)
setFontLoader(() => void import('./fontProvider').then((m) => m.start()));
registerSettingsPage({
  path: ['Editor', 'XAML Preview'], title: 'XAML Preview',
  keywords: ['xaml', 'wpf', 'preview', 'designer', 'host', 'render', 'dotnet desktop runtime', 'assemblies'],
  load: () => import('./SettingsPage'),
});

toolWindows.register({ id: TOOL_ID, category: 'WPF & XAML', defaultVisible: false, description: 'Live preview of the current XAML file.', title: 'XAML Preview', icon: 'eye', anchor: 'right', stripeGroup: 'top', defaultSize: 480, component: () => import('./Panel') });

async function openPreview(path?: string): Promise<void> {
  const active = EditorService.activePath;
  if (path && isXaml(path) && path !== active) await EditorService.openFile(path);
  if (!isXaml(path ?? EditorService.activePath)) notify({ kind: 'info', title: 'XAML Preview', message: 'Open a .xaml file to preview it.', timeoutMs: 3000 });
  show();
}

registerAction({
  id: 'xaml.preview.open', title: 'Preview XAML', category: 'View', icon: 'eye', keys: KEYS, aliases: ['xaml', 'wpf', 'designer', 'render', 'preview'],
  menu: { path: ['View', 'Tool Windows'], order: 91, group: 'wpf' },
  run: (ctx) => openPreview((ctx.args as { path?: string } | undefined)?.path),
});
registerAction({ id: 'xaml.preview.refresh', title: 'XAML Preview: Refresh', category: 'View', aliases: ['xaml', 'preview', 'render'], run: async () => { const p = active(); if (p) (await rt()).sessionManager.refresh(p, 'manual'); } });
registerAction({
  id: 'xaml.preview.split', title: 'XAML Preview: Toggle Split Preview', category: 'View', icon: 'columns', aliases: ['xaml', 'preview', 'side by side'],
  menu: { path: ['View'], order: 92, group: 'xaml-preview' },
  run: () => {
    const p = EditorService.activePath;
    if (!isXaml(p)) return void notify({ kind: 'info', title: 'XAML Preview', message: 'Open a .xaml file first.', timeoutMs: 3000 });
    useSplitPreview.getState().toggle(p);
  },
});
const layoutAction = (mode: 'code' | 'split' | 'design', title: string): void => void registerAction({
  id: `xaml.preview.layout.${mode}`, title: `XAML Preview: ${title}`, category: 'View', aliases: ['xaml', 'preview', 'design', 'split', 'code'],
  run: () => {
    const p = EditorService.activePath;
    if (!isXaml(p)) return void notify({ kind: 'info', title: 'XAML Preview', message: 'Open a .xaml file first.', timeoutMs: 3000 });
    useSplitPreview.getState().setMode(p, mode);
  },
});
layoutAction('code', 'Code Only');
layoutAction('split', 'Split (Code + Design)');
layoutAction('design', 'Design Only');
registerAction({
  id: 'xaml.preview.orientation.toggle', title: 'XAML Preview: Toggle Side-by-Side / Stacked', category: 'View', aliases: ['xaml', 'preview', 'orientation', 'vertical', 'horizontal'],
  run: () => {
    const p = EditorService.activePath;
    if (isXaml(p)) useSplitPreview.getState().toggleOrientation(p);
  },
});
registerAction({ id: 'xaml.preview.restartHost', title: 'XAML Preview: Restart Host', category: 'View', run: async () => void (await import('./hostClient')).previewHost.restart() });
registerAction({ id: 'xaml.preview.stopHost', title: 'XAML Preview: Stop Host', category: 'View', run: async () => void (await import('./hostClient')).previewHost.stop('action') });
registerAction({
  id: 'xaml.preview.testHost', title: 'XAML Preview: Test Host', category: 'View',
  run: async () => {
    const r = await (await import('./hostClient')).previewHost.test();
    notify({ kind: r.ok ? 'info' : 'error', title: 'XAML Preview host', message: r.text, timeoutMs: r.ok ? 5000 : 0 });
  },
});
registerAction({ id: 'xaml.preview.diagnostics', title: 'XAML Preview: Diagnostics…', category: 'View', aliases: ['xaml', 'preview', 'font', 'runtime', 'wpf', 'diagnostics', 'self test'], run: async () => void (await import('./diagnosticsDialog')).showPreviewDiagnostics() });
registerAction({ id: 'xaml.preview.copyImage', title: 'XAML Preview: Copy Image', category: 'View', run: async () => void (await import('./exportImage')).copyPreviewImage(active()) });
registerAction({ id: 'xaml.preview.savePng', title: 'XAML Preview: Save PNG…', category: 'View', run: async () => void (await import('./exportImage')).savePreviewPng(active()) });

registerEditorMenuContributor((ed) => {
  const m = ed.getModel();
  if (!m || m.getLanguageId() !== 'xaml') return [];
  return [
    menuSeparator('xaml-preview-sep'),
    { id: 'xaml-preview', label: 'Preview XAML', icon: 'eye', shortcut: shortcutOf('xaml.preview.open'), run: () => void openPreview() },
  ];
});

EditorService.onDidOpen((e) => {
  if (pvAutoOpen() && isXaml(e.path)) show();
});

// a renamed/moved XAML file keeps its preview session, picture and remembered view settings
EditorService.onDidRenameFile((e) => {
  if (isXaml(e.oldPath) || isXaml(e.newPath)) {
    useSplitPreview.getState().move(e.oldPath, e.newPath);
    void rt().then((m) => m.sessionManager.rename(e.oldPath, e.newPath));
  }
});
