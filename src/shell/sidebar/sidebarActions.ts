import { anchorOf, useLayout } from '@/state/layout.store';
import { presetSet, type PresetId } from '@/state/sidebar';
import { notify } from '@/state/notifications.store';
import { useSettingsDialog } from '@/features/settings/dialogStore';
import { toolWindows } from '@/shell/toolWindows';
import { clearOverride, getOverride, getShownNow, setShown, setShownMany } from './sidebarState';

export const SIDEBAR_SETTINGS_PAGE = ['Appearance & Behavior', 'Tool Windows'];

export const isOpen = (id: string): boolean => {
  const a = anchorOf(id);
  return !!a && (useLayout.getState().active[a] === id || !!useLayout.getState().floatOpen[id]);
};

/** Unchecking: the window closes if it is open, and a toast offers Undo (which restores icon AND open state). */
export function hideFromSidebar(id: string, withToast = true): void {
  const d = toolWindows.get(id);
  if (!d) return;
  const wasOpen = isOpen(id);
  if (wasOpen) useLayout.getState().hideToolWindow(id);
  setShown(id, false);
  if (!withToast) return;
  notify({
    kind: 'info', title: `Hidden ‘${d.title}’`, message: 'Still available via its shortcut, View ▸ Tool Windows and the ⋯ button.', timeoutMs: 6000,
    actions: [{ label: 'Undo', run: () => { setShown(id, true); if (wasOpen) useLayout.getState().showToolWindow(id); } }],
  });
}

export function toggleShown(id: string): void {
  if (getShownNow().has(id)) hideFromSidebar(id);
  else setShown(id, true);
}

export function showAll(): void {
  setShownMany(new Set(toolWindows.list().map((d) => d.id)));
}

export function hideAllExceptActive(): void {
  const a = useLayout.getState().active;
  setShownMany(new Set([a.left, a.right, a.bottom].filter((x): x is string => !!x)));
}

export function resetToDefault(): void {
  clearOverride();
  useLayout.getState().resetSidebar();
}

export function applyPreset(p: PresetId): void {
  setShownMany(presetSet(p, toolWindows.list()));
}

export const hasWorkspaceOverride = (): boolean => getOverride() !== null;

export function openSidebarSettings(): void {
  useSettingsDialog.getState().show(SIDEBAR_SETTINGS_PAGE);
}
