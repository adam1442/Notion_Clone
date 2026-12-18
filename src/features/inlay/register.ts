import { registerAction } from '@/actions/registry';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { setSetting } from '@/features/settings/api';
import { startInlayAppearance } from './appearance';
import { getInlaySettings, INLAY_DEFS } from './settings';

/** Inlay hints (agent 18): settings page, toggle action, appearance CSS. The provider itself lives in lsp/adapters/inlayHints.ts. */
registerSettings(INLAY_DEFS);
registerSettingsPage({ path: ['Editor', 'Inlay Hints'], title: 'Inlay Hints', keywords: ['parameter names', 'type hints', 'var', 'lambda', 'hint', 'roslyn'], load: () => import('./InlayHintsPage') });
startInlayAppearance();

registerAction({
  id: 'editor.toggleInlayHints', title: 'Toggle Inlay Hints', category: 'View',
  keys: { rider: ['Ctrl+Alt+Shift+H'], vs: ['Ctrl+Alt+Shift+H'], vscode: ['Ctrl+Alt+Shift+H'] },
  aliases: ['parameter hints', 'type hints'],
  menu: { path: ['View'], order: 91, group: 'editor-hints' },
  checked: () => getInlaySettings().enabled,
  run: () => void setSetting('inlay.enabled', !getInlaySettings().enabled),
});
