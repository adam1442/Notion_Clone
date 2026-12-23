import type { SettingDefinition, SettingType } from './types';

const AB = 'Appearance & Behavior';

type Extra = Partial<Pick<SettingDefinition, 'description' | 'enum' | 'enumLabels' | 'min' | 'max' | 'step' | 'unit' | 'restartRequired' | 'experimental' | 'multiline' | 'visibleWhen' | 'group' | 'scope' | 'order' | 'validate'>>;
const d = (key: string, type: SettingType, def: unknown, title: string, category: string[], extra: Extra = {}): SettingDefinition => ({ key, type, default: def, title, category, scope: 'app', ...extra });

export const NOTIFICATION_GROUPS: readonly { id: string; title: string }[] = [
  { id: 'general', title: 'General' },
  { id: 'build', title: 'Build and run' },
  { id: 'git', title: 'Version control' },
  { id: 'lsp', title: 'Language server' },
  { id: 'memory', title: 'Memory and performance' },
  { id: 'project', title: 'Project system' },
  { id: 'search', title: 'Search and replace' },
];

const APPEARANCE = [AB, 'Appearance'];
const SYSTEM = [AB, 'System Settings'];
const NOTIF = [AB, 'Notifications'];
const MEM = [AB, 'Memory & Performance'];
const EXPL = ['Tools', 'File Explorer'];
const SEARCHC = ['Tools', 'Search'];

/** Settings owned by agent 8 (appearance, startup, notifications, memory, advanced). */
export const OWN_DEFINITIONS: SettingDefinition[] = [
  d('appearance.theme', 'string', 'islands-dark', 'Theme', APPEARANCE, { description: 'Id of a theme folder in data/themes (islands-dark, islands-light, …) or "system" to follow the OS. Pick one in Settings ▸ Appearance ▸ Themes.', group: 'Theme' }),
  d('appearance.systemDarkTheme', 'string', 'islands-dark', 'Theme used when the OS is dark', APPEARANCE, { description: 'Only used when the theme is "system".', group: 'Theme' }),
  d('appearance.systemLightTheme', 'string', 'islands-light', 'Theme used when the OS is light', APPEARANCE, { description: 'Only used when the theme is "system".', group: 'Theme' }),
  d('appearance.uiFont', 'string', '', 'UI font', APPEARANCE, { description: 'Font family of menus, trees and dialogs. Empty = Inter with Vazirmatn fallback.', group: 'Fonts and zoom' }),
  d('appearance.uiFontSize', 'number', 13, 'UI font size', APPEARANCE, { min: 10, max: 20, unit: 'px', group: 'Fonts and zoom' }),
  d('appearance.zoom', 'number', 100, 'Interface zoom', APPEARANCE, { min: 50, max: 200, step: 10, unit: '%', description: 'Scales the whole window (CSS zoom).', group: 'Fonts and zoom' }),
  d('appearance.compactMode', 'boolean', false, 'Compact mode', APPEARANCE, { description: 'Smaller row heights in trees and lists.', group: 'UI options' }),
  d('appearance.reduceMotion', 'boolean', false, 'Reduce motion', APPEARANCE, { description: 'Disables animations and transitions. Also forced by Power Save Mode and prefers-reduced-motion.', group: 'UI options' }),
  d('appearance.stripeSize', 'enum', 'normal', 'Tool window stripes', APPEARANCE, { enum: ['normal', 'compact'], enumLabels: { normal: 'Normal (40 px)', compact: 'Compact (32 px)' }, group: 'UI options' }),
  d('ui.density', 'enum', 'default', 'Density', APPEARANCE, { enum: ['compact', 'default', 'comfortable'], enumLabels: { compact: 'Compact', default: 'Default', comfortable: 'Comfortable' }, description: 'Row heights and paddings of menus, trees, tabs and controls.', group: 'Look and feel' }),
  d('ui.accent', 'enum', 'blue', 'Accent color', APPEARANCE, { enum: ['blue', 'indigo', 'violet', 'teal', 'green', 'orange', 'red', 'pink', 'custom'], enumLabels: { blue: 'Blue (default)', indigo: 'Indigo', violet: 'Violet', teal: 'Teal', green: 'Green', orange: 'Orange', red: 'Red', pink: 'Pink', custom: 'Custom…' }, description: 'Selection, focus ring, primary buttons and switches.', group: 'Look and feel' }),
  d('ui.accentCustom', 'color', '#3370e6', 'Custom accent color', APPEARANCE, { visibleWhen: (get) => get('ui.accent') === 'custom', description: 'Hex color #RRGGBB. Text on accent buttons switches between white and dark automatically.', group: 'Look and feel' }),
  d('ui.cornerStyle', 'enum', 'default', 'Corner style', APPEARANCE, { enum: ['sharp', 'default', 'round'], enumLabels: { sharp: 'Sharp', default: 'Default', round: 'Round' }, description: 'Radius of controls, menus, tabs and islands.', group: 'Look and feel' }),
  d('ui.animations', 'enum', 'full', 'Animations', APPEARANCE, { enum: ['full', 'reduced', 'none'], enumLabels: { full: 'Full', reduced: 'Reduced (fades only)', none: 'None' }, description: 'Menus, dialogs and toasts animate for at most 120 ms. Power Save Mode and “Reduce motion” force None.', group: 'Look and feel' }),
  d('ui.menus.icons', 'boolean', true, 'Show icons in menus', APPEARANCE, { group: 'Menus' }),
  d('ui.menus.shortcuts', 'boolean', true, 'Show keyboard shortcuts in menus', APPEARANCE, { group: 'Menus' }),
  d('ui.menus.mnemonics', 'boolean', true, 'Underline mnemonics when a menu is opened with the keyboard', APPEARANCE, { group: 'Menus' }),
  d('ui.menus.showDisabled', 'enum', 'dim', 'Unavailable menu items', APPEARANCE, { enum: ['dim', 'hide'], enumLabels: { dim: 'Dim (rarely useful ones are hidden)', hide: 'Hide all' }, description: 'What to do with menu items that cannot be used right now.', group: 'Menus' }),

  d('startup.behavior', 'enum', 'reopen', 'On startup', SYSTEM, { enum: ['reopen', 'welcome'], enumLabels: { reopen: 'Reopen the last project', welcome: 'Show the Welcome screen' }, group: 'Startup' }),
  d('system.confirmExit', 'boolean', true, 'Confirm leaving the window with unsaved changes', SYSTEM, { group: 'Confirmations' }),
  d('system.powerSave', 'boolean', false, 'Power Save Mode', SYSTEM, { description: 'Turns off semantic highlighting, inlay hints, code lens, minimap, bracket colorization, occurrence highlighting, inline blame, auto-fetch, background analysis and animations.', group: 'Power' }),
  d('system.powerSaveSuggest', 'boolean', true, 'Suggest Power Save Mode when running on battery', SYSTEM, { group: 'Power' }),

  d('notifications.enabled', 'boolean', true, 'Show balloon notifications', NOTIF, { description: 'When off, notifications go straight to the Notifications tool window.', group: 'General' }),
  d('notifications.seconds', 'number', 6, 'Balloon timeout', NOTIF, { min: 2, max: 60, unit: 's', group: 'General' }),
  ...NOTIFICATION_GROUPS.map((g, i) => d(`notifications.group.${g.id}`, 'boolean', true, `Show balloons: ${g.title}`, NOTIF, { group: 'Groups', order: i })),

  d('memory.showIndicator', 'boolean', true, 'Show memory indicator in the status bar', MEM, { group: 'Indicator' }),
  d('memory.warnMb', 'number', 600, 'Warning threshold', MEM, { min: 100, max: 8192, step: 50, unit: 'MB', description: 'The indicator turns yellow above this value.', group: 'Indicator' }),
  d('memory.criticalMb', 'number', 1000, 'Critical threshold', MEM, { min: 200, max: 16384, step: 50, unit: 'MB', description: 'The indicator turns red above this value.', group: 'Indicator' }),
  d('memory.idleDispose', 'boolean', true, 'Dispose models of tabs that stay in the background', MEM, { description: 'Clean, unpinned, non-visible editor models are released and recreated (with caret and scroll position) when the tab is activated.', group: 'Idle disposal' }),
  d('memory.idleMinutes', 'number', 10, 'Idle timeout', MEM, { min: 1, max: 240, unit: 'min', visibleWhen: (g) => g('memory.idleDispose') === true, group: 'Idle disposal' }),
  d('memory.hiddenScrollback', 'number', 500, 'Terminal scrollback kept while hidden', MEM, { min: 0, max: 20000, step: 100, unit: 'lines', description: 'Free Memory trims hidden terminals to this many lines.', group: 'Budgets' }),
  d('memory.lspPrompt', 'boolean', true, 'Offer to restart the language server when it exceeds its memory cap', MEM, { group: 'Budgets' }),

  d('explorer.confirmDelete', 'boolean', true, 'Confirm before deleting files and folders', EXPL, { description: 'Explorer ▸ Delete asks first. Turn off to delete immediately (Undo is not available for Explorer deletes).', group: 'Confirmations' }),
  d('explorer.hiddenNames', 'string[]', ['bin', 'obj', '.vs', '.idea', 'node_modules', '.git'], 'Hidden names', EXPL, { description: 'One name per line. Matching files and folders are hidden unless “Show hidden files” is on (bin/obj have their own option).', group: 'Hidden items' }),
  d('system.fileReload', 'enum', 'reload', 'When an open file changes on disk', SYSTEM, { enum: ['reload', 'prompt'], enumLabels: { reload: 'Reload silently when it has no unsaved changes', prompt: 'Always ask (show the banner)' }, description: 'Files with unsaved changes always show the Reload / Keep mine banner.', group: 'Files' }),
  d('search.persianVariants', 'boolean', true, 'Match Persian/Arabic variants by default', SEARCHC, { description: 'Find in Files and the Text tab of Search Everywhere treat ك=ک, ي=ی, Arabic/Persian digits and ZWNJ as equal. The ی toggle in the Find popup overrides it per search.', group: 'Persian' }),

  d('advanced.startupProfiler', 'boolean', false, 'Show the Startup Profiler', ['Advanced'], { description: 'Adds “Startup Profiler” to Help and the status-bar menu; marks are always recorded.', group: 'Diagnostics' }),
  d('advanced.logLevel', 'enum', 'info', 'Application log level', ['Advanced'], { enum: ['debug', 'info', 'warn', 'error'], group: 'Diagnostics' }),
  d('advanced.enableDevTools', 'boolean', false, 'Enable DevTools (desktop app)', ['Advanced'], { description: 'Allows F12 / Inspect in the portable build. Takes effect after restarting the app. Debug builds always have DevTools.', group: 'Desktop' }),
  d('advanced.nativeFileDrop', 'boolean', true, 'Open files dropped from Windows Explorer (desktop app)', ['Advanced'], { description: 'Required to open dropped files/folders with their real paths. On Windows it disables in-app drag & drop (tab reordering, moving files in the Explorer tool window). Takes effect after restarting the app.', group: 'Desktop' }),
  d('experimental.idlePreload', 'boolean', true, 'Preload heavy panels when the machine is idle', ['Advanced'], { experimental: true, description: 'Preloads Monaco, Settings and Git UI after startup unless Power Save Mode is on.', group: 'Experimental' }),
  d('experimental.contentVisibility', 'boolean', true, 'Use CSS containment on islands', ['Advanced'], { experimental: true, description: 'content-visibility/contain reduce layout work on weak GPUs; turn off if you see painting glitches.', group: 'Experimental' }),
];

/** Overlay applied while Power Save Mode is on (values are NOT written to the user's settings). */
export const POWER_SAVE_OVERLAY: Record<string, unknown> = {
  'editor.minimap': false,
  'editor.bracketColorization': false,
  'editor.smoothScrolling': false,
  'editor.cursorBlinking': 'solid',
  'editor.stickyScroll': false,
  'lsp.semanticHighlighting': false,
  'lsp.analysisScope': 'none',
  'git.inlineBlame': false,
  'git.autoFetch': false,
  'appearance.reduceMotion': true,
};
