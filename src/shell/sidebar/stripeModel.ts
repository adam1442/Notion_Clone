import { resolveAll, slotMembers, type StripeConfig, type StripeEntry, type StripeSide } from '@/state/sidebar';
import type { Anchor, ToolWindowDescriptor } from '@/shell/toolWindows';

export interface StripeItem {
  id: string;
  d: ToolWindowDescriptor;
  entry: StripeEntry;
  /** Hidden from the sidebar but currently open → dimmed, dotted icon until it is closed. */
  temporary: boolean;
  active: boolean;
}
export interface StripeModel { top: StripeItem[]; bottom: StripeItem[] }

export function buildStripeModel(
  side: StripeSide,
  descs: readonly ToolWindowDescriptor[],
  config: StripeConfig,
  shown: ReadonlySet<string>,
  active: Record<Anchor, string | null>,
  showTemporary: boolean,
  /** Open floating windows (they are highlighted like docked, visible ones). */
  floatOpen: Readonly<Record<string, number>> = {},
): StripeModel {
  const all = resolveAll(descs, config);
  const mk = (group: 'top' | 'bottom'): StripeItem[] =>
    slotMembers(all, side, group)
      .filter((r) => shown.has(r.d.id) || (showTemporary && (active[r.entry.anchor] === r.d.id || !!floatOpen[r.d.id])))
      .map((r) => ({ id: r.d.id, d: r.d, entry: r.entry, temporary: !shown.has(r.d.id), active: active[r.entry.anchor] === r.d.id || !!floatOpen[r.d.id] }));
  return { top: mk('top'), bottom: mk('bottom') };
}
