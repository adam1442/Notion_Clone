import { StatusText } from '@/shell/StatusBar';
import { useDebug } from '@/features/debug/state';
import { useLayout } from '@/state/layout.store';
import { menuSeparator, showMenuBelow, type MenuItem } from '@/ui/menuStore';
import { STATE_LABEL } from './patterns';
import { HotReload, useHotReload, type HrSession } from './service';

const shortLabel = (s: HrSession): string => (s.state === 'waiting' ? 'ready' : STATE_LABEL[s.state]);

function menuFor(s: HrSession): MenuItem[] {
  const items: MenuItem[] = [];
  if (s.prompt) {
    items.push({ id: 'yes', label: 'Restart Now (apply the rude edit)', run: () => void HotReload.answer(s.runId, true) });
    items.push({ id: 'no', label: 'Keep Running — restart when ready', run: () => void HotReload.answer(s.runId, false) });
    items.push(menuSeparator('p'));
  }
  if (s.xamlPending) items.push({ id: 'xaml', label: 'Rebuild & Restart (XAML changed)', run: () => void HotReload.rebuildNow(s.runId) });
  items.push({ id: 'apply', label: 'Apply Hot Reload Changes (save modified files)', run: () => void HotReload.apply() });
  items.push({ id: 'restart', label: 'Restart (rebuild)', run: () => void HotReload.restart(s.runId) });
  items.push(menuSeparator('s'));
  items.push({ id: 'open', label: 'Show Run Window', run: () => useLayout.getState().showToolWindow('run') });
  return items;
}

/** Status bar: 🔥 Hot Reload: ready / applying / needs restart / error. Hidden while no watch session exists. */
export function HotReloadWidget() {
  const sessions = useHotReload((s) => s.sessions);
  const debugging = useDebug((s) => s.status !== 'idle');
  const live = Object.values(sessions).filter((s) => s.state !== 'stopped');
  const s = live[live.length - 1];
  if (!s) return debugging ? <StatusText tooltip="Hot Reload is unavailable while debugging (netcoredbg has no Hot Reload). Stop debugging and use Run ▸ Run with Hot Reload.">🔥 Hot Reload: off while debugging</StatusText> : null;
  const tip = `${s.note ?? ''}${s.note ? ' · ' : ''}applied ${s.applied}×${s.hotReload ? '' : ' · restart-only mode'}${s.xamlSeen ? ` · XAML: ${s.xamlSeen === 'watch' ? 'handled by dotnet watch' : 'not handled by dotnet watch'}` : ''}`;
  return (
    <StatusText tooltip={tip} onClick={(e) => showMenuBelow(e.currentTarget, menuFor(s))}>
      🔥 Hot Reload: {shortLabel(s)}
    </StatusText>
  );
}

/** Chip for the Run tab header (only for Hot Reload sessions). */
export function HotReloadChip({ runId }: { runId: string }) {
  const s = useHotReload((x) => x.sessions[runId]);
  if (!s) return null;
  return (
    <button className="kc-chip" data-tooltip={s.note ?? 'dotnet watch'} onClick={(e) => showMenuBelow(e.currentTarget, menuFor(s))}>
      🔥 {shortLabel(s)}
      {s.applied > 0 ? ` · ${s.applied}` : ''}
    </button>
  );
}
