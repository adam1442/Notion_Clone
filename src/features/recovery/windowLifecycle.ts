/**
 * Window / app close handling (desktop `onCloseRequested` in platform/tauri/shell.ts, browser `beforeunload` in app/startup.ts).
 *
 *   requestExit()  → true when the window may close.
 *     • no dirty tabs ........................ close, journal cleared, lock removed
 *     • files.hotExit = remember ............. flush the journal, keep it, remove the lock, close WITHOUT asking
 *     • otherwise + system.confirmExit ....... Save / Don’t Save / Cancel (same dialog as closing a tab)
 *     • otherwise, confirmation disabled ..... close and discard (the user turned the prompt off)
 *   Tab close / Close All / Close Others are handled by EditorService.closeTab(s) (same dialog).
 */
import { confirmClose } from '@/features/editor/service/uiState';
import { dirtyPaths, saveDoc } from '@/features/editor/service/saveService';
import { getSetting } from '@/features/settings/api';
import { clearJournal, flushJournal } from './journal';
import { releaseLock } from './recoveryService';
import { hotExitMode } from './settings';

export async function markCleanExit(clear: boolean): Promise<void> {
  if (clear) await clearJournal();
  await releaseLock();
}

export async function requestExit(): Promise<boolean> {
  const dirty = dirtyPaths();
  if (dirty.length === 0) {
    await markCleanExit(true);
    return true;
  }
  if (hotExitMode() === 'remember') {
    await flushJournal();
    await markCleanExit(false);
    return true;
  }
  if (getSetting<boolean>('system.confirmExit')) {
    const choice = await confirmClose(dirty);
    if (choice === 'cancel') return false;
    if (choice === 'save') for (const p of dirty) if (!(await saveDoc(p))) return false;
  }
  await markCleanExit(true);
  return true;
}

/** Browser: only decides whether the native “Leave site?” prompt is needed (no async work is possible there). */
export const needsUnloadPrompt = (): boolean => dirtyPaths().length > 0 && hotExitMode() !== 'remember' && getSetting<boolean>('system.confirmExit');
