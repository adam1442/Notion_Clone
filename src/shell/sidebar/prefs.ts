import { useMemo } from 'react';
import { useSettings } from '@/state/settings.store';
import type { SettingDefinition } from '@/features/settings/types';

export const OVERRIDE_KEY = 'sidebar.workspaceVisible';
const CAT = ['Appearance & Behavior', 'Tool Windows'];

export type StripeSpacing = 'tight' | 'normal' | 'relaxed';
export interface SidebarPrefs {
  compact: boolean;
  spacing: StripeSpacing;
  numbers: boolean;
  autohide: boolean;
  temporary: boolean;
  tooltips: boolean;
}

export const GAPS: Record<StripeSpacing, number> = { tight: 0, normal: 2, relaxed: 6 };
export const buttonSize = (p: SidebarPrefs): number => (p.compact ? 28 : 36);

export function readPrefs(v: Record<string, unknown>): SidebarPrefs {
  const sp = v['sidebar.spacing'];
  return {
    compact: v['sidebar.compact'] === true,
    spacing: sp === 'tight' || sp === 'relaxed' ? sp : 'normal',
    numbers: v['sidebar.showNumbers'] === true,
    autohide: v['sidebar.hoverReveal'] === true,
    temporary: v['sidebar.showTemporaryIcons'] !== false,
    tooltips: v['sidebar.richTooltips'] !== false,
  };
}

export function useSidebarPrefs(): SidebarPrefs {
  const v = useSettings((s) => s.values);
  return useMemo(() => readPrefs(v), [v]);
}

const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition =>
  ({ key, type, default: def, title, category: CAT, scope: 'workspace', ...extra });

/** Rendered by the generated settings form below the custom “Tool Windows” list (see SidebarSettingsPage). */
export const SIDEBAR_DEFINITIONS: SettingDefinition[] = [
  d('sidebar.compact', 'boolean', false, 'Compact stripe', { description: 'Smaller stripe buttons (28 px instead of 36 px).', group: 'Stripe', order: 1 }),
  d('sidebar.spacing', 'enum', 'normal', 'Spacing between icons', { enum: ['tight', 'normal', 'relaxed'], enumLabels: { tight: 'Tight (0 px)', normal: 'Normal (2 px)', relaxed: 'Relaxed (6 px)' }, group: 'Stripe', order: 2 }),
  d('sidebar.showNumbers', 'boolean', false, 'Show tool window numbers', { description: 'Small digit badge for the Alt+N shortcut.', group: 'Stripe', order: 3 }),
  d('sidebar.hoverReveal', 'boolean', false, 'Hover to reveal stripes', { description: 'Stripes are hidden; move the pointer to the window edge to show them. Useful in distraction-free mode.', group: 'Stripe', order: 4 }),
  d('sidebar.richTooltips', 'boolean', true, 'Tooltips with description', { description: 'Name, shortcut and a short description.', group: 'Stripe', order: 5 }),
  d('sidebar.showTemporaryIcons', 'boolean', true, 'Show icons of hidden tool windows while they are open', { description: 'Dimmed icon with a dotted outline; removed again when the window is closed.', group: 'Behavior', order: 6 }),
  d('sidebar.autoPresetByProjectKind', 'boolean', false, 'Choose the preset by project kind', { scope: 'app', description: 'When a workspace with a WPF project opens, use the “WPF Developer” preset for that workspace (stored as a workspace override).', group: 'Behavior', order: 7 }),
  d(OVERRIDE_KEY, 'string[]', [], 'Tool windows shown in this workspace', { description: 'Workspace override of the sidebar. Empty = use the app-wide layout.', visibleWhen: () => false, group: 'Behavior', order: 8 }),
];
