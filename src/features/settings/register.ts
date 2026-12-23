import type { ComponentType } from 'react';
import { registerAction } from '@/actions/registry';
import { registerActionSearchSource } from '@/features/search/providers/actionsProvider';
import { openSettings } from './dialogStore';
import { OWN_DEFINITIONS } from './definitions';
import { listDefinitions, registerSettings, registerSettingsPage } from './registry';

registerSettings(OWN_DEFINITIONS);

const named = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => (): Promise<{ default: ComponentType }> => load().then((m) => ({ default: m[name] }));
const editor = (): Promise<typeof import('./pages/EditorPages')> => import('./pages/EditorPages');
const tools = (): Promise<typeof import('./pages/ToolPages')> => import('./pages/ToolPages');
const templates = (): Promise<typeof import('./pages/TemplatesPages')> => import('./pages/TemplatesPages');
const system = (): Promise<typeof import('./pages/SystemPages')> => import('./pages/SystemPages');
const BED = 'Build, Execution, Deployment';

registerSettingsPage({ path: ['Plugins'], title: 'Plugins', keywords: ['extensions', 'shader', 'glsl', 'plugin manager'], load: () => import('@/features/plugins/PluginsPage').then((m) => ({ default: m.PluginsPage })), showForm: false });
registerSettingsPage({ path: ['Keymap'], title: 'Keymap', keywords: ['shortcut', 'hotkey', 'binding', 'scheme', 'visual studio', 'vs code'], load: () => import('./pages/KeymapPage'), showForm: false });
registerSettingsPage({ path: ['Appearance & Behavior', 'Themes'], title: 'Themes', keywords: ['theme', 'dark', 'light', 'json', 'colors', 'icons', 'islands'], load: () => import('./pages/ThemesPage').then((m) => ({ default: m.ThemesPage })), showForm: false });
registerSettingsPage({ path: ['Editor', 'Font'], title: 'Font', keywords: ['jetbrains mono', 'vazirmatn', 'ligatures', 'line height'], load: named(editor, 'FontPreviewPage') });
registerSettingsPage({ path: ['Editor', 'Color Scheme'], title: 'Color Scheme', keywords: ['token', 'syntax', 'theme'], load: () => import('./pages/SchemePage').then((m) => ({ default: m.RiderSchemePage })), showForm: false });
registerSettingsPage({ path: ['Editor', 'Code Style', 'C#'], title: 'C#', keywords: ['editorconfig', 'indent', 'namespace', 'formatting'], load: named(editor, 'CodeStylePage'), showForm: false });
registerSettingsPage({ path: ['Editor', 'Live Templates'], title: 'Live Templates', keywords: ['snippets', 'abbreviation'], load: named(templates, 'LiveTemplatesPage'), showForm: false });
registerSettingsPage({ path: ['Editor', 'File and Code Templates'], title: 'File and Code Templates', keywords: ['new file', 'class template'], load: named(templates, 'FileTemplatesPage'), showForm: false });
registerSettingsPage({ path: [BED, '.NET'], title: '.NET', keywords: ['sdk', 'global.json', 'msbuild', 'nuget', 'dotnet'], load: named(tools, 'DotnetPage') });
registerSettingsPage({ path: [BED, 'Language Servers'], title: 'Language Servers', keywords: ['roslyn', 'csharp-ls', 'lsp'], load: named(tools, 'LanguageServersPage') });
registerSettingsPage({ path: ['Version Control', 'Git'], title: 'Git', keywords: ['executable', 'fetch', 'blame'], load: named(tools, 'GitPage') });
registerSettingsPage({ path: ['Tools', 'Terminal'], title: 'Terminal', keywords: ['shell', 'powershell', 'profile'], load: named(tools, 'TerminalProfilesPage') });
registerSettingsPage({ path: ['Tools', 'File Explorer'], title: 'File Explorer', keywords: ['hidden', 'nesting', 'bin', 'obj'], load: named(tools, 'ExplorerPage') });
registerSettingsPage({ path: ['Appearance & Behavior', 'Memory & Performance'], title: 'Memory & Performance', keywords: ['gc', 'ram', 'budget', 'power save'], load: named(system, 'MemoryPage') });
registerSettingsPage({ path: ['Advanced'], title: 'Advanced', keywords: ['reset', 'experimental', 'profiler', 'log level'], load: named(system, 'AdvancedPage') });

registerAction({
  id: 'settings.open',
  title: 'Settings…',
  category: 'File',
  icon: 'settings',
  defaultKeys: ['Ctrl+Alt+S'],
  aliases: ['preferences', 'options'],
  run: (_c, a) => openSettings(typeof a === 'string' ? a : (a as { page?: string } | undefined)?.page),
});

// Find Action / Search Everywhere: “Settings: …” entries for every registered setting.
registerActionSearchSource(() => listDefinitions().map((d) => ({ id: `settings:${d.key}`, title: `Settings: ${d.title}`, category: 'Settings', aliases: [d.key, ...d.category], run: () => openSettings(d.key) })));
