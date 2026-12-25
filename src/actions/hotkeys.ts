import { create } from 'zustand';
import type { Unsubscribe } from '@/platform/types';
import { isElement } from '@/ui/overlayDoc';
import { contextKeys } from './contextKeys';
import { eventToKey, formatKeybinding, hasCommandModifier } from './keys';
import { doubleShiftAction, getKeymapIndex, type IndexedBinding } from './keymap/keymap';
import { executeAction, getAction, isActionEnabled } from './registry';

export const CHORD_TIMEOUT_MS = 2000;
export const DOUBLE_SHIFT_MS = 350;

/** Drives the "waiting for second keystroke…" status bar hint. */
export const useChordStatus = create<{ pending: string | null }>(() => ({ pending: null }));

function isEditable(t: EventTarget | null): boolean {
  return isElement(t) && !!t.closest('input, textarea, select, [contenteditable="true"]') && !t.closest('.monaco-editor');
}

function live(list: IndexedBinding[] | undefined): IndexedBinding[] {
  if (!list) return [];
  return list
    .filter((b) => {
      const a = getAction(b.id);
      return !!a && isActionEnabled(a, { source: 'keyboard' });
    })
    .sort((x, y) => (y.when?.length ?? 0) - (x.when?.length ?? 0));
}

/** True while a modal search/navigation popup owns the keyboard: only `search.*` / `nav.*` actions stay reachable. */
function blockedByPopup(id: string): boolean {
  return !!contextKeys.get('popupOpen') && !/^(search|nav)\./.test(id);
}

/**
 * Global keydown → action router (capture phase, so it runs before Monaco: registered actions win over Monaco defaults).
 * Layout independent (event.code), chords with timeout, double-Shift detection. Returns an uninstall function.
 */
export function installHotkeys(target: Window = window, beforeRun?: (actionId: string) => void): Unsubscribe {
  let pending: string[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let shiftDown = false;
  let shiftDirty = false;
  let lastShiftUp = 0;

  const reset = (): void => {
    pending = [];
    if (timer !== null) clearTimeout(timer);
    timer = null;
    useChordStatus.setState({ pending: null });
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.isComposing || e.keyCode === 229 || e.getModifierState?.('AltGraph')) return;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      if (!e.repeat) {
        shiftDown = true;
        shiftDirty = e.ctrlKey || e.altKey || e.metaKey;
      }
      return;
    }
    shiftDirty = true;
    const key = eventToKey(e);
    if (!key) return;
    if (pending.length > 0 && key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      reset();
      return;
    }
    if (isElement(e.target) && e.target.closest('[data-key-capture]')) return; // Settings ▸ Keymap capture field
    if (isEditable(e.target) && !hasCommandModifier(key)) return;

    const index = getKeymapIndex();
    const resolve = (seq: string[]): 'run' | 'wait' | 'none' => {
      const cands = live(index.byFirst.get(seq[0])).filter((c) => !blockedByPopup(c.id));
      const longer = cands.some((c) => c.seq.length > seq.length && seq.every((s, i) => s === c.seq[i]));
      const exact = cands.find((c) => c.seq.length === seq.length && c.seq.every((s, i) => s === seq[i]));
      if (exact && !longer) {
        e.preventDefault();
        e.stopPropagation();
        reset();
        beforeRun?.(exact.id);
        void executeAction(exact.id, undefined, 'keyboard');
        return 'run';
      }
      if (longer) {
        e.preventDefault();
        e.stopPropagation();
        pending = seq;
        if (timer !== null) clearTimeout(timer);
        timer = setTimeout(reset, CHORD_TIMEOUT_MS);
        useChordStatus.setState({ pending: `${seq.map((s) => formatKeybinding(s)).join(', ')}` });
        return 'wait';
      }
      return 'none';
    };

    if (resolve([...pending, key]) === 'none') {
      const hadPending = pending.length > 0;
      reset();
      if (hadPending) resolve([key]);
    }
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.code !== 'ShiftLeft' && e.code !== 'ShiftRight') return;
    const clean = shiftDown && !shiftDirty;
    shiftDown = false;
    if (!clean) {
      lastShiftUp = 0;
      return;
    }
    const now = performance.now();
    if (lastShiftUp && now - lastShiftUp <= DOUBLE_SHIFT_MS) {
      lastShiftUp = 0;
      const id = doubleShiftAction();
      if (id) {
        beforeRun?.(id);
        void executeAction(id, undefined, 'keyboard');
      }
    } else {
      lastShiftUp = now;
    }
  };

  const onBlur = (): void => {
    shiftDown = false;
    lastShiftUp = 0;
    reset();
  };

  target.addEventListener('keydown', onKeyDown, true);
  target.addEventListener('keyup', onKeyUp, true);
  target.addEventListener('blur', onBlur);
  return () => {
    target.removeEventListener('keydown', onKeyDown, true);
    target.removeEventListener('keyup', onKeyUp, true);
    target.removeEventListener('blur', onBlur);
    reset();
  };
}
