import { adopter } from '@/core/registrationScope';
import { registerAction } from '@/actions/registry';
import { registerSettings } from '@/features/settings/registry';
import { toolWindows } from '@/shell/toolWindows';
import { notify } from '@/state/notifications.store';
import type { SettingDefinition } from '@/features/settings/types';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.assets` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  const PAGE = ['Languages & Frameworks', 'WPF Assets'];
  const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, description: string, group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, description, category: PAGE, scope: 'app', group, ...extra });

  /** WPF Asset Browser (agent 28). Startup cost: setting definitions, a tool-window descriptor, a few actions. Everything else is lazy. */
  registerSettings([
    d('assets.hoverPreview', 'boolean', true, 'Image preview on hover (XAML and C# strings)', 'Shows a ≤256 px preview for Source="…" values and string literals that point to project images. Off in Power Save Mode.', 'Preview'),
    d('assets.thumbnailSize', 'number', 28, 'Thumbnail size in the list (px)', 'Thumbnails are decoded lazily at reduced size and kept in an LRU of at most 300 entries.', 'Preview', { min: 16, max: 64, step: 2 }),
    d('assets.maxImageMB', 'number', 20, 'Skip images larger than (MB)', 'Larger files are never decoded; the row shows a warning instead.', 'Preview', { min: 1, max: 100 }),
    d('assets.explorerThumbnails', 'boolean', false, 'Thumbnails in the Explorer (not implemented yet)', 'Reserved for a future version. The Assets window is the supported way to see thumbnails.', 'Explorer', { experimental: true }),
  ]);

  toolWindows.register({ id: 'assets', category: 'WPF & XAML', defaultVisible: false, description: 'Images, fonts and resources of a WPF project.', title: 'Assets', icon: 'package', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 360, component: () => import('./AssetsPanel') });

  registerAction({
    id: 'assets.show',
    title: 'Show WPF Assets Window',
    category: 'View',
    aliases: ['images', 'resources', 'pack uri', 'thumbnails', 'build action'],
    keys: { rider: ['Ctrl+Alt+Shift+A'], vs: ['Ctrl+Alt+Shift+A'], vscode: ['Ctrl+Alt+Shift+A'] },
    menu: { path: ['View', 'Tool Windows'], order: 60, group: 'assets' },
    run: async () => { (await import('@/state/layout.store')).useLayout.getState().showToolWindow('assets'); },
  });

  // The hover provider is registered once, the first time a XAML or C# document becomes active.
  let armed = false;
  const adopt = adopter();
  async function armHover(): Promise<void> {
    if (armed) return;
    armed = true;
    const [{ useGroups }, { installAssetHover, disposeAssetHover }] = await Promise.all([import('@/features/editor/service/groupsStore'), import('./hover')]);
    const g = useGroups.getState();
    const hasDoc = (p: string | null | undefined): boolean => !!p && /\.(xaml|axaml|cs)$/i.test(p);
    const start = (): void => {
      adopt({ dispose: disposeAssetHover });
      void installAssetHover();
    };
    if (Object.values(g.groups).some((x) => hasDoc(x.active))) return start();
    const off = useGroups.subscribe((s) => {
      if (Object.values(s.groups).some((x) => hasDoc(x.active))) { off(); start(); }
    });
    adopt({ dispose: off });
  }
  void armHover();

  registerAction({
    id: 'assets.insertImage',
    title: 'Insert Image Source from Project Assets…',
    category: 'Editor',
    aliases: ['insert image xaml'],
    when: 'editorFocus',
    run: async () => {
      const { useLayout } = await import('@/state/layout.store');
      useLayout.getState().showToolWindow('assets');
      notify({ kind: 'info', title: 'Assets', message: 'Pick an image and press “Insert <Image>”, or drag it into the XAML editor.', timeoutMs: 4000 });
    },
  });
}
