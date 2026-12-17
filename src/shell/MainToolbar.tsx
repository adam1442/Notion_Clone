import { IconButton } from '@/ui/IconButton';
import { showContextMenu, showMenuBelow } from '@/ui/contextMenu';
import { executeAction } from '@/actions/registry';
import { getKeybindingLabel, useKeymap } from '@/actions/keymap/keymap';
import { useNav } from '@/features/search/navHistory';
import { useSettings } from '@/state/settings.store';
import { platform } from '@/app/services';
import { buildMainMenu, buildSettingsMenu } from './mainMenu';
import { MenuBar } from './MenuBar';
import { AppMark, IS_NATIVE } from './NativeTitleBar';
import { ProjectWidget, RunWidget, VcsWidget, WindowControls } from './toolbarWidgets';

/** Title-bar-integrated toolbar. Every empty area is a drag region (Tauri `data-tauri-drag-region`). */
export function MainToolbar() {
  const separate = useSettings((s) => s.values['ui.mainMenuSeparateToolbar'] === true);
  const canBack = useNav((s) => s.back.length > 0);
  const canForward = useNav((s) => s.forward.length > 0);
  useKeymap((s) => s.scheme); // re-render tooltips when the scheme changes
  return (
    <header className="toolbar" data-tauri-drag-region onContextMenu={(e) => showContextMenu(e, buildSettingsMenu())}>
      {IS_NATIVE && <AppMark />}
      {separate ? <MenuBar /> : <IconButton icon="menu" title="Main Menu" onClick={(e) => showMenuBelow(e.currentTarget, buildMainMenu())} />}
      <IconButton icon="back" title="Back" shortcut={getKeybindingLabel('nav.back')} disabled={!canBack} onClick={() => void executeAction('nav.back', undefined, 'toolbar')} />
      <IconButton icon="forward" title="Forward" shortcut={getKeybindingLabel('nav.forward')} disabled={!canForward} onClick={() => void executeAction('nav.forward', undefined, 'toolbar')} />
      <ProjectWidget />
      <VcsWidget />
      {/* Under Tauri the drag-region script already toggles maximize on double-click; a second handler would undo it. */}
      <div className="toolbar-drag" data-tauri-drag-region onDoubleClick={IS_NATIVE ? undefined : () => void platform().window.toggleMaximize()} />
      <RunWidget />
      <IconButton icon="search" title="Search Everywhere" shortcut={getKeybindingLabel('search.everywhere')} onClick={() => void executeAction('search.everywhere', undefined, 'toolbar')} />
      <IconButton icon="settings" title="Settings" onClick={(e) => showMenuBelow(e.currentTarget, buildSettingsMenu())} />
      <WindowControls />
    </header>
  );
}
