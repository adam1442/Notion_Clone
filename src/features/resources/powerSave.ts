import { useSettings } from '@/state/settings.store';
import { notify } from '@/state/notifications.store';
import { scheduleIdle } from '@/core/async';
import { POWER_SAVE_OVERLAY } from '@/features/settings/definitions';
import { getSetting, setSetting } from '@/features/settings/api';
import { docEvents } from '@/features/editor/service/documents';
import { allOpenPaths } from '@/features/editor/service/groupsStore';

export const isPowerSave = (): boolean => useSettings.getState().values['system.powerSave'] === true;
export const usePowerSaveOn = (): boolean => useSettings((s) => s.values['system.powerSave'] === true);
export const setPowerSave = (on: boolean): void => void setSetting('system.powerSave', on);
export const togglePowerSave = (): void => setPowerSave(!isPowerSave());

const powerOptions = (on: boolean) => ({ occurrencesHighlight: on ? 'off' : 'singleFile', selectionHighlight: !on, hover: { delay: on ? 700 : 300 }, matchBrackets: on ? 'near' : 'always' }) as const;
let createSub: { dispose(): void } | null = null;

/** Editor options that have no setting of their own: occurrences highlight and hover delay (also applied to editors created later). */
async function applyEditorOptions(on: boolean): Promise<void> {
  if (allOpenPaths().length === 0 && !createSub) return; // never load Monaco just for this
  const { loadMonaco } = await import('@/features/editor/monaco/loader');
  const monaco = await loadMonaco();
  for (const ed of monaco.editor.getEditors()) ed.updateOptions(powerOptions(on));
  createSub?.dispose();
  createSub = on ? monaco.editor.onDidCreateEditor((ed) => ed.updateOptions(powerOptions(true))) : null;
}

/**
 * Power Save Mode. The overlay (definitions.ts) sits on top of the user's values, so the user's own choices
 * are untouched and return when the mode is switched off. Not covered: FS-watcher breadth (needs native support, see TAURI_HANDOFF).
 */
export function installPowerSave(): () => void {
  let current = false;
  let initial = true;
  const sync = (): void => {
    const on = isPowerSave();
    if (on === current) return;
    current = on;
    useSettings.getState().setOverlay(on ? POWER_SAVE_OVERLAY : {});
    if (!initial) void applyEditorOptions(on).catch(() => undefined);
  };
  sync();
  initial = false;
  const off1 = useSettings.subscribe(sync);
  const off2 = docEvents.opened.event(() => { if (current) void applyEditorOptions(true).catch(() => undefined); });
  const off3 = scheduleIdle(() => void suggestOnBattery(), 8000);
  return () => { off1(); off2(); off3(); };
}

interface BatteryManager { charging: boolean; level: number }

async function suggestOnBattery(): Promise<void> {
  const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> };
  if (!nav.getBattery || isPowerSave() || !getSetting<boolean>('system.powerSaveSuggest')) return;
  try {
    const b = await nav.getBattery();
    if (b.charging || b.level > 0.6 || sessionStorage.getItem('kk.powerSaveAsked')) return;
    sessionStorage.setItem('kk.powerSaveAsked', '1');
    notify({ kind: 'info', title: 'Running on battery', message: 'Turn on Power Save Mode to reduce CPU and memory use?', timeoutMs: 0, actions: [{ label: 'Enable', run: () => setPowerSave(true) }, { label: 'Not now', run: () => undefined }] });
  } catch { /* Battery API unavailable */ }
}
