import { registerAction } from '@/actions/registry';
import { docEvents } from '@/features/editor/service/documents';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { openSettings } from '@/features/settings/dialogStore';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { EditorService } from '@/features/editor/service/EditorService';
import { DIAGNOSTICS_DEFINITIONS, DIAGNOSTICS_KEYWORDS } from './defs';
import { DIAGNOSTICS_SETTINGS_PAGE, currentLevelOfPath, setLevelOfPath } from './highlightMenu';
import { NEXT_LEVEL } from './highlightLevel';
import { markerPipeline } from './markerPipeline';
import { ensureDiagnosticsInstalled, subscribeDiagnosticsRuntime } from './runtime';
import { HighlightLevelWidget } from './ui/StatusWidget';
import { PAGE_ROOT, type HighlightLevel } from './types';

/** Feature entry: settings definitions + pages, status widget, actions. Monaco wiring is lazy (first opened document / settings page). */
registerSettings(DIAGNOSTICS_DEFINITIONS);
subscribeDiagnosticsRuntime();

const lazyPage = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) => (): Promise<{ default: React.ComponentType }> => load().then((m) => ({ default: m[name] }));
const pages: { name: string; keywords: string[]; load: () => Promise<{ default: React.ComponentType }> }[] = [
  { name: 'Display', keywords: DIAGNOSTICS_KEYWORDS, load: lazyPage(() => import('./ui/DisplayPage'), 'DisplayPage') },
  { name: 'Sources & Filters', keywords: ['source', 'problems window', 'highlighting level', 'max markers', 'build', 'xaml', 'git conflicts'], load: lazyPage(() => import('./ui/SourcesPage'), 'SourcesPage') },
  { name: 'Severity by Code & Groups', keywords: ['nullable', 'suppress', 'override', 'group', 'CS8618', 'editorconfig', 'dotnet_diagnostic', 'unused', 'obsolete'], load: lazyPage(() => import('./ui/CodesPage'), 'CodesPage') },
  { name: 'Gutter, Ruler & Inline', keywords: ['gutter', 'glyph', 'overview ruler', 'minimap', 'error lens', 'inline message'], load: lazyPage(() => import('./ui/GutterPage'), 'GutterPage') },
  { name: 'Presets', keywords: ['preset', 'rider', 'vs code', 'visual studio', 'export', 'import', 'reset'], load: lazyPage(() => import('./ui/PresetsPage'), 'PresetsPage') },
];
for (const p of pages) registerSettingsPage({ path: [...PAGE_ROOT, p.name], title: p.name, keywords: p.keywords, load: p.load, showForm: false });

statusBarWidgets.register({ id: 'diagnostics.highlightLevel', title: 'Highlighting Level', align: 'right', priority: 15, component: HighlightLevelWidget });

registerAction({
  id: 'editor.setHighlightingLevel',
  title: 'Set Highlighting Level (All → Errors only → Syntax only)',
  category: 'Editor',
  aliases: ['hector', 'inspections level', 'highlighting'],
  run: (_c, arg) => {
    const path = EditorService.activePath;
    if (!path) return;
    const a = typeof arg === 'string' ? arg : (arg as { level?: string } | undefined)?.level;
    const next: HighlightLevel = a === 'all' || a === 'errors' || a === 'syntax' ? a : NEXT_LEVEL[currentLevelOfPath(path)];
    setLevelOfPath(path, next);
  },
});
registerAction({ id: 'diagnostics.openSettings', title: 'Diagnostics Appearance Settings…', category: 'Editor', aliases: ['squiggles', 'underline', 'error lens', 'inspections'], run: () => openSettings(DIAGNOSTICS_SETTINGS_PAGE) });

markerPipeline.onFirstUse(() => void ensureDiagnosticsInstalled());
let once = false;
docEvents.opened.event(() => {
  if (once) return;
  once = true;
  void ensureDiagnosticsInstalled();
});
