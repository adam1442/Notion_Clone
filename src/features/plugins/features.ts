import type { PluginManifest } from '@/plugins';

export interface FeatureItem {
  title: string;
  detail?: string;
}
export interface FeatureGroup {
  id: string;
  title: string;
  items: FeatureItem[];
}

/** “What does this plugin add?” — generated from `manifest.contributes` only (never from code). */
export function describeFeatures(manifest: PluginManifest): FeatureGroup[] {
  const c = manifest.contributes;
  const groups: FeatureGroup[] = [];
  const add = (id: string, title: string, items: FeatureItem[]): void => {
    if (items.length > 0) groups.push({ id, title, items });
  };
  const keyOf = (command: string): string | undefined => c.keybindings?.find((k) => k.command === command)?.key;

  add('languages', 'Languages', (c.languages ?? []).map((l) => ({ title: l.label ?? l.id, detail: [...(l.extensions ?? []), ...(l.filenames ?? [])].join(', ') || undefined })));
  add('grammars', 'Syntax highlighting', (c.grammars ?? []).map((g) => ({ title: g.language, detail: g.path })));
  add('commands', 'Commands', (c.commands ?? []).map((cmd) => ({ title: cmd.category ? `${cmd.category}: ${cmd.title}` : cmd.title, detail: [cmd.id, keyOf(cmd.id)].filter(Boolean).join('  ·  ') })));
  const keybindingsWithoutCommand = (c.keybindings ?? []).filter((k) => !(c.commands ?? []).some((cmd) => cmd.id === k.command));
  add('keybindings', 'Keyboard shortcuts', keybindingsWithoutCommand.map((k) => ({ title: k.key, detail: k.command })));
  add('settings', 'Settings', Object.entries(c.configuration?.properties ?? {}).map(([key, prop]) => ({ title: prop.title ?? key, detail: `${key} — ${prop.description}` })));
  add('snippets', 'Snippets', (c.snippets ?? []).map((s) => ({ title: s.language, detail: s.path })));
  add('semantic', 'Semantic token types', (c.semanticTokenTypes ?? []).map((t) => ({ title: t.id, detail: t.description })));
  add('statusBar', 'Status bar items', (c.statusBarItems ?? []).map((i) => ({ title: i.text, detail: i.tooltip ?? i.language })));
  add('fileIcons', 'File icons', (c.fileIcons ?? []).map((f) => ({ title: [...(f.extensions ?? []), ...(f.filenames ?? [])].join(', ') || 'icon', detail: f.iconName })));
  return groups;
}

export const countFeatures = (manifest: PluginManifest): number => describeFeatures(manifest).reduce((n, g) => n + g.items.length, 0);
