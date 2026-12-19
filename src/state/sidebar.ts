import type { Anchor, ToolWindowDescriptor } from '@/shell/toolWindows';

/**
 * Pure sidebar (tool window stripe) model. No React, no stores — everything is testable under node (see `sidebarChecks.ts`).
 *
 * Placement rules (one place, on purpose):
 *  - `anchor` decides WHERE THE PANEL OPENS (left / right island, or the bottom island).
 *  - the left stripe shows `left` windows (group top | bottom) and `bottom` windows (always its lower group, like Rider),
 *  - the right stripe shows `right` windows (group top | bottom).
 */
export type StripeGroup = 'top' | 'bottom';
export type StripeSide = 'left' | 'right';

export interface StripeEntry {
  visible: boolean;
  anchor: Anchor;
  group: StripeGroup;
  order: number;
}
export type StripeConfig = Record<string, StripeEntry>;

export const SIDEBAR_VERSION = 1;
export const ORDER_STEP = 10;

export type PlacementId = 'left-top' | 'left-bottom' | 'right-top' | 'right-bottom' | 'bottom';
export interface Placement { id: PlacementId; label: string; anchor: Anchor; group: StripeGroup }
export const PLACEMENTS: readonly Placement[] = [
  { id: 'left-top', label: 'Left top', anchor: 'left', group: 'top' },
  { id: 'left-bottom', label: 'Left bottom', anchor: 'left', group: 'bottom' },
  { id: 'right-top', label: 'Right top', anchor: 'right', group: 'top' },
  { id: 'right-bottom', label: 'Right bottom', anchor: 'right', group: 'bottom' },
  { id: 'bottom', label: 'Bottom', anchor: 'bottom', group: 'bottom' },
];

export function normalizePlacement(anchor: Anchor, group: StripeGroup): { anchor: Anchor; group: StripeGroup } {
  return { anchor, group: anchor === 'bottom' ? 'bottom' : group };
}

export function placementOf(e: Pick<StripeEntry, 'anchor' | 'group'>): PlacementId {
  return e.anchor === 'bottom' ? 'bottom' : (`${e.anchor}-${e.group}` as PlacementId);
}

export function slotOf(e: Pick<StripeEntry, 'anchor' | 'group'>): { side: StripeSide; group: StripeGroup } {
  return { side: e.anchor === 'right' ? 'right' : 'left', group: e.anchor === 'bottom' ? 'bottom' : e.group };
}

/** Which anchor/group a window gets when dropped into stripe slot `side:group` (a left-anchored window keeps its anchor in the lower left group). */
export function placementForDrop(side: StripeSide, group: StripeGroup, currentAnchor: Anchor): { anchor: Anchor; group: StripeGroup } {
  if (side === 'right') return { anchor: 'right', group };
  if (group === 'top') return { anchor: 'left', group: 'top' };
  return { anchor: currentAnchor === 'left' ? 'left' : 'bottom', group: 'bottom' };
}

export function defaultEntry(d: ToolWindowDescriptor, index: number): StripeEntry {
  const p = normalizePlacement(d.anchor, d.stripeGroup);
  return { visible: d.defaultVisible === true, anchor: p.anchor, group: p.group, order: index * ORDER_STEP };
}

export function resolveEntry(d: ToolWindowDescriptor, index: number, config: StripeConfig): StripeEntry {
  const c = config[d.id];
  if (!c) return defaultEntry(d, index);
  const p = normalizePlacement(c.anchor, c.group);
  return { visible: c.visible, anchor: p.anchor, group: p.group, order: c.order };
}

export interface Resolved { d: ToolWindowDescriptor; index: number; entry: StripeEntry }

export function resolveAll(descs: readonly ToolWindowDescriptor[], config: StripeConfig): Resolved[] {
  return descs.map((d, index) => ({ d, index, entry: resolveEntry(d, index, config) }));
}

export const byOrder = (a: Resolved, b: Resolved): number => a.entry.order - b.entry.order || a.index - b.index;

export function slotMembers(all: readonly Resolved[], side: StripeSide, group: StripeGroup): Resolved[] {
  return all.filter((r) => { const s = slotOf(r.entry); return s.side === side && s.group === group; }).sort(byOrder);
}

/** Ids shown in the stripe: workspace override (non-empty list) wins over the app-level `visible` flags. */
export function computeShown(descs: readonly ToolWindowDescriptor[], config: StripeConfig, override: readonly string[] | null): Set<string> {
  const out = new Set<string>();
  descs.forEach((d, i) => {
    if (override ? override.includes(d.id) : resolveEntry(d, i, config).visible) out.add(d.id);
  });
  return out;
}

export function setVisibleIn(descs: readonly ToolWindowDescriptor[], config: StripeConfig, id: string, visible: boolean): StripeConfig {
  const i = descs.findIndex((d) => d.id === id);
  if (i < 0) return config;
  return { ...config, [id]: { ...resolveEntry(descs[i], i, config), visible } };
}

export function setVisibleSet(descs: readonly ToolWindowDescriptor[], config: StripeConfig, ids: ReadonlySet<string>): StripeConfig {
  const next: StripeConfig = { ...config };
  descs.forEach((d, i) => { next[d.id] = { ...resolveEntry(d, i, config), visible: ids.has(d.id) }; });
  return next;
}

export interface MoveTarget { anchor: Anchor; group: StripeGroup; /** Insert before this window; null/undefined = at the end of the slot. */ beforeId?: string | null }

/** Moves `id` to `target`, renumbering the destination slot (all members become explicit entries; visibility is preserved). */
export function moveInConfig(descs: readonly ToolWindowDescriptor[], config: StripeConfig, id: string, target: MoveTarget): StripeConfig {
  const all = resolveAll(descs, config);
  const me = all.find((r) => r.d.id === id);
  if (!me) return config;
  const p = normalizePlacement(target.anchor, target.group);
  const moved: StripeEntry = { ...me.entry, anchor: p.anchor, group: p.group };
  const slot = slotOf(moved);
  const members = slotMembers(all, slot.side, slot.group).filter((r) => r.d.id !== id);
  let at = target.beforeId ? members.findIndex((r) => r.d.id === target.beforeId) : -1;
  if (at < 0) at = members.length;
  const next: StripeConfig = { ...config };
  const seq: Array<{ id: string; entry: StripeEntry }> = members.map((r) => ({ id: r.d.id, entry: r.entry }));
  seq.splice(at, 0, { id, entry: moved });
  seq.forEach((s, i) => { next[s.id] = { ...s.entry, order: i * ORDER_STEP }; });
  return next;
}

/** One step earlier / later among the windows `isShown` says are on the stripe (hidden ones are skipped). */
export function stepInConfig(descs: readonly ToolWindowDescriptor[], config: StripeConfig, id: string, dir: -1 | 1, isShown: (id: string) => boolean): StripeConfig {
  const all = resolveAll(descs, config);
  const me = all.find((r) => r.d.id === id);
  if (!me) return config;
  const slot = slotOf(me.entry);
  const members = slotMembers(all, slot.side, slot.group);
  const vis = members.filter((r) => r.d.id === id || isShown(r.d.id));
  const pos = vis.findIndex((r) => r.d.id === id);
  const neighbor = vis[pos + dir];
  if (!neighbor) return config;
  const ni = members.findIndex((r) => r.d.id === neighbor.d.id);
  const before = dir < 0 ? neighbor.d.id : members[ni + 1]?.d.id ?? null;
  return moveInConfig(descs, config, id, { anchor: me.entry.anchor, group: me.entry.group, beforeId: before });
}

// ── presets ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type PresetId = 'minimal' | 'dotnet' | 'wpf' | 'debugging' | 'all';
export const PRESET_IDS: readonly PresetId[] = ['minimal', 'dotnet', 'wpf', 'debugging', 'all'];

const DOTNET = ['explorer', 'git-commit', 'git-log', 'terminal', 'run', 'build', 'problems', 'structure', 'find', 'tests', 'nuget'];
export const PRESETS: Record<PresetId, { title: string; description: string; ids: readonly string[] | 'all' }> = {
  minimal: { title: 'Minimal', description: 'Explorer, Commit, Terminal, Run, Problems.', ids: ['explorer', 'git-commit', 'terminal', 'run', 'problems'] },
  dotnet: { title: '.NET Developer', description: 'Project, Git, Build/Run, Tests, NuGet, Structure.', ids: DOTNET },
  wpf: { title: 'WPF Developer', description: '.NET Developer plus XAML Preview, WPF Resources, Assets, Binding Errors.', ids: [...DOTNET, 'debug', 'xamlPreview', 'wpfResources', 'assets', 'bindingErrors'] },
  debugging: { title: 'Debugging', description: 'Explorer, Debug, Run, Build, Problems, Terminal, Binding Errors, Structure.', ids: ['explorer', 'debug', 'run', 'build', 'problems', 'terminal', 'structure', 'bindingErrors', 'git-commit'] },
  all: { title: 'All', description: 'Every tool window.', ids: 'all' },
};

export function presetSet(preset: PresetId, descs: readonly ToolWindowDescriptor[]): Set<string> {
  const p = PRESETS[preset].ids;
  const known = new Set(descs.map((d) => d.id));
  return new Set(p === 'all' ? known : p.filter((id) => known.has(id)));
}

// ── persistence & migration ─────────────────────────────────────────────────────────────────────────────────────────────

export interface SavedSidebarLayout {
  stripeConfig?: unknown;
  stripeOrder?: unknown;
  sidebar?: { version?: unknown };
}

const isAnchor = (v: unknown): v is Anchor => v === 'left' || v === 'right' || v === 'bottom';
const isGroup = (v: unknown): v is StripeGroup => v === 'top' || v === 'bottom';

/** Drops malformed entries (hand-edited / future files) instead of failing. */
export function sanitizeConfig(raw: unknown): StripeConfig {
  const out: StripeConfig = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const e = v as Record<string, unknown>;
    if (typeof e.visible !== 'boolean' || !isAnchor(e.anchor) || !isGroup(e.group) || typeof e.order !== 'number' || !Number.isFinite(e.order)) continue;
    const p = normalizePlacement(e.anchor, e.group);
    out[id] = { visible: e.visible, anchor: p.anchor, group: p.group, order: e.order };
  }
  return out;
}

/** The pre-sidebar layout showed every window, ordered by `stripeOrder["side:group"]`. Reproduces exactly that, explicitly. */
export function legacyConfig(descs: readonly ToolWindowDescriptor[], stripeOrder: unknown): StripeConfig {
  const orders = stripeOrder && typeof stripeOrder === 'object' ? (stripeOrder as Record<string, unknown>) : {};
  const bySlot = new Map<string, Array<{ d: ToolWindowDescriptor; index: number }>>();
  descs.forEach((d, index) => {
    const e = defaultEntry(d, index);
    const s = slotOf(e);
    const k = `${s.side}:${s.group}`;
    bySlot.set(k, [...(bySlot.get(k) ?? []), { d, index }]);
  });
  const out: StripeConfig = {};
  for (const [k, list] of bySlot) {
    const o = Array.isArray(orders[k]) ? (orders[k] as unknown[]) : [];
    const rank = (id: string): number => { const i = o.indexOf(id); return i < 0 ? o.length : i; };
    list.sort((a, b) => rank(a.d.id) - rank(b.d.id) || a.index - b.index);
    list.forEach((r, i) => {
      const e = defaultEntry(r.d, r.index);
      out[r.d.id] = { ...e, visible: true, order: i * ORDER_STEP };
    });
  }
  return out;
}

export interface MigrationResult { config: StripeConfig; version: number; pending: boolean }

/** `saved` = the persisted layout. Version ≥ 1 → as saved. Older layout (no `sidebar.version`) → keep EVERYTHING visible + ask once. */
export function migrateSidebar(saved: SavedSidebarLayout, descs: readonly ToolWindowDescriptor[]): MigrationResult {
  const v = typeof saved.sidebar?.version === 'number' ? saved.sidebar.version : 0;
  if (v >= SIDEBAR_VERSION) return { config: sanitizeConfig(saved.stripeConfig), version: v, pending: false };
  const kept = sanitizeConfig(saved.stripeConfig);
  const config = Object.keys(kept).length ? { ...legacyConfig(descs, saved.stripeOrder), ...kept } : legacyConfig(descs, saved.stripeOrder);
  return { config, version: 0, pending: true };
}

// ── overflow ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Keeps at most `cap` items; active ones are never pushed into the overflow. Order of `items` is preserved. */
export function splitOverflow<T extends { id: string; active: boolean }>(items: readonly T[], cap: number): { kept: T[]; overflow: T[] } {
  if (!Number.isFinite(cap) || items.length <= cap) return { kept: [...items], overflow: [] };
  const c = Math.max(0, Math.floor(cap));
  const keep = new Set<string>(items.filter((i) => i.active).slice(0, c).map((i) => i.id));
  for (const i of items) { if (keep.size >= c) break; keep.add(i.id); }
  return { kept: items.filter((i) => keep.has(i.id)), overflow: items.filter((i) => !keep.has(i.id)) };
}

/** How many buttons fit into `height` px (reserving `fixed` px for the permanent buttons, one slot for the overflow button when needed). */
export function stripeCapacity(height: number, pitch: number, fixed: number, count: number): number {
  const fit = Math.floor((height - fixed) / pitch);
  return count <= fit ? Infinity : Math.max(0, fit - 1);
}
