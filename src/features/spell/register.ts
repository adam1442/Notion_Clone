import { trackFn } from '@/core/registrationScope';
import { registerAction } from '@/actions/registry';
import { getSetting } from '@/features/settings/api';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { useSettings } from '@/state/settings.store';
import { notify } from '@/state/notifications.store';

/**
 * Registers this feature. Called by the built-in plugin `kekenik.spell` (src/plugins/builtin) inside a registration scope,
 * so everything registered here is undone when the plugin is disabled.
 */
export function register(): void {
  const CAT = ['Editor', 'Spelling'];
  const S = (key: string, type: 'boolean' | 'string[]' | 'number' | 'enum', def: unknown, title: string, extra: Record<string, unknown> = {}) =>
    ({ key, type, default: def, title, category: CAT, scope: 'app' as const, ...extra });

  registerSettings([
    S('spell.enabled', 'boolean', false, 'Enable spell checking', { group: 'General', description: 'Off by default: the English dictionary alone needs tens of MB. Not active in Power Save Mode or in large files.' }),
    S('spell.languages', 'string[]', ['en'], 'Languages (one per line)', { group: 'General', description: 'English is bundled. Other languages need data\\dictionaries\\<lang>\\<lang>.aff + .dic (e.g. fa for Persian).' }),
    S('spell.severity', 'enum', 'hint', 'Report misspellings as', { group: 'General', enum: ['hint', 'info', 'warning'], enumLabels: { hint: 'Hint (dotted underline by default)', info: 'Suggestion', warning: 'Warning' }, description: 'Spelling findings are normal diagnostics from the source “Spelling”: the underline style, colors and visibility of this category are set in Diagnostics ▸ Appearance.' }),
    S('spell.scope.comments', 'boolean', true, 'Check comments', { group: 'Scope' }),
    S('spell.scope.strings', 'boolean', true, 'Check string literals', { group: 'Scope' }),
    S('spell.scope.identifiers', 'boolean', false, 'Check identifiers (camelCase / PascalCase / snake_case split)', { group: 'Scope' }),
    S('spell.scope.xamlText', 'boolean', true, 'Check XAML text attributes (Content, Text, Header, ToolTip, Title)', { group: 'Scope' }),
    S('spell.scope.text', 'boolean', true, 'Check Markdown and plain text', { group: 'Scope' }),
    S('spell.minLength', 'number', 3, 'Minimum word length', { group: 'Limits', min: 2, max: 8 }),
    S('spell.maxWordsPerPass', 'number', 3000, 'Maximum words per pass', { group: 'Limits', min: 200, max: 20000, step: 200, description: 'Hard cap per editor pass (a pass covers the visible part of the file).' }),
    S('spell.unloadMinutes', 'number', 10, 'Unload dictionaries after being idle for', { group: 'Limits', min: 0, max: 240, unit: 'min', description: '0 = keep loaded.' }),
    S('spell.ignorePatterns', 'string[]', [], 'Ignore patterns (regular expressions, one per line)', { group: 'Ignore', description: 'URLs, e-mail addresses, hex colors, GUIDs, ALL-CAPS short words and words with digits are always ignored.' }),
    S('spell.userWords', 'string[]', [], 'User dictionary (one word per line)', { group: 'Dictionaries' }),
    S('spell.workspaceWords', 'string[]', [], 'Workspace dictionary (one word per line)', { group: 'Dictionaries', scope: 'workspace' }),
  ]);
  registerSettingsPage({ path: CAT, title: 'Spelling', keywords: ['spell', 'dictionary', 'typo', 'persian', 'farsi', 'hunspell'], load: () => import('./SpellPage') });

  registerAction({
    id: 'spell.toggle', title: 'Toggle Spell Checker', category: 'Code', aliases: ['spelling', 'typos'],
    keys: { rider: ['Ctrl+Alt+Shift+J'], vs: ['Ctrl+Alt+Shift+J'], vscode: ['Ctrl+Alt+Shift+J'] },
    menu: { path: ['Code'], order: 80, group: 'spell' },
    checked: () => getSetting<boolean>('spell.enabled'),
    run: () => useSettings.getState().setValue('spell.enabled', !getSetting<boolean>('spell.enabled'), 'app'),
  });
  registerAction({
    id: 'spell.checkNow', title: 'Check Spelling Now', category: 'Code', aliases: ['recheck spelling'],
    menu: { path: ['Code'], order: 81, group: 'spell' },
    enabled: () => getSetting<boolean>('spell.enabled'),
    run: async () => { const m = await import('./spellChecker'); m.rescheduleAll(); notify({ kind: 'info', title: 'Spell check scheduled', timeoutMs: 1500 }); },
  });

  /** The checker module (worker, dictionaries) is only imported once the switch is on; turning it off releases everything. */
  let loaded: Promise<typeof import('./spellChecker')> | null = null;
  const apply = (on: boolean): void => {
    if (on) { loaded ??= import('./spellChecker'); void loaded.then((m) => m.enable()); }
    else if (loaded) void loaded.then((m) => m.disable());
  };
  let lastOn = false;
  trackFn(useSettings.subscribe((s, p) => {
    const on = s.values['spell.enabled'] === true;
    if (on !== lastOn) { lastOn = on; apply(on); return; }
    if (on && Object.keys(s.values).some((k) => k.startsWith('spell.') && s.values[k] !== p.values[k])) void loaded?.then((m) => m.rescheduleAll());
  }));
  // The plugin is activated after settings were hydrated, so the subscription above would never see the switch turn on.
  if (useSettings.getState().values['spell.enabled'] === true) { lastOn = true; apply(true); }
  // Disabling the plugin releases the worker and dictionaries exactly like switching the setting off does.
  trackFn(() => { if (lastOn) { lastOn = false; apply(false); } });
}
