import { useMemo } from 'react';
import { useLayout } from '@/state/layout.store';
import { useSettings } from '@/state/settings.store';
import { computeShown } from '@/state/sidebar';
import { toolWindows, useToolWindowRegistry } from '@/shell/toolWindows';
import { OVERRIDE_KEY } from './prefs';

/** Placeholder id: an override that deliberately shows nothing (an empty list would mean “no override”). */
const NONE = '__none__';

export function asIds(v: unknown): string[] | null {
  return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string') ? (v as string[]) : null;
}
export const getOverride = (): string[] | null => asIds(useSettings.getState().values[OVERRIDE_KEY]);

/** Ids whose icon is in the stripe right now (workspace override ▸ app config ▸ descriptor defaults). */
export function getShownNow(): Set<string> {
  return computeShown(toolWindows.list(), useLayout.getState().stripeConfig, getOverride());
}

export function useShownSet(): Set<string> {
  const descs = useToolWindowRegistry((s) => s.items);
  const config = useLayout((s) => s.stripeConfig);
  const raw = useSettings((s) => s.values[OVERRIDE_KEY]);
  return useMemo(() => computeShown(descs, config, asIds(raw)), [descs, config, raw]);
}

export function setShownMany(ids: ReadonlySet<string>): void {
  if (getOverride()) useSettings.getState().setValue(OVERRIDE_KEY, ids.size ? [...ids] : [NONE], 'workspace');
  else useLayout.getState().setStripeVisibleSet(ids);
}

export function setShown(id: string, visible: boolean): void {
  if (getOverride()) {
    const cur = getShownNow();
    if (visible) cur.add(id); else cur.delete(id);
    setShownMany(cur);
  } else useLayout.getState().setStripeVisible(id, visible);
}

export function clearOverride(): void {
  useSettings.getState().resetValue(OVERRIDE_KEY, 'workspace');
}

export function setOverride(ids: ReadonlySet<string>): void {
  useSettings.getState().setValue(OVERRIDE_KEY, ids.size ? [...ids] : [NONE], 'workspace');
}
