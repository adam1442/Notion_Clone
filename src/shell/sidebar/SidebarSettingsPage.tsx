import { useMemo, useState, type DragEvent, type KeyboardEvent } from 'react';
import { getKeybindingLabel } from '@/actions/keymap/keymap';
import { useLayout } from '@/state/layout.store';
import { PLACEMENTS, PRESET_IDS, PRESETS, placementOf, resolveAll, slotOf, type PlacementId } from '@/state/sidebar';
import { useWorkspace } from '@/state/workspace.store';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Select } from '@/ui/Select';
import { UiIcon } from '@/ui/icons/UiIcon';
import { useToolWindowRegistry } from '@/shell/toolWindows';
import { applyPreset, resetToDefault, showAll } from './sidebarActions';
import { clearOverride, getOverride, setOverride, setShown, useShownSet } from './sidebarState';
import { useSettings } from '@/state/settings.store';
import { OVERRIDE_KEY } from './prefs';

const SLOT_RANK: Record<string, number> = { 'left:top': 0, 'left:bottom': 1, 'right:top': 2, 'right:bottom': 3 };
const PLACEMENT_OPTIONS = PLACEMENTS.map((p) => ({ value: p.id, label: p.label }));

/** Settings ▸ Appearance & Behavior ▸ Tool Windows (the option rows below it are generated from SIDEBAR_DEFINITIONS). */
export default function SidebarSettingsPage() {
  const descs = useToolWindowRegistry((s) => s.items);
  const config = useLayout((s) => s.stripeConfig);
  const place = useLayout((s) => s.placeToolWindow);
  const step = useLayout((s) => s.stepToolWindow);
  const shown = useShownSet();
  const hasWorkspace = useWorkspace((s) => s.kind !== 'none');
  const override = useSettings((s) => s.values[OVERRIDE_KEY]);
  const [overId, setOverId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const overridden = Array.isArray(override) && override.length > 0;

  const rows = useMemo(() => resolveAll(descs, config).sort((a, b) => {
    const sa = slotOf(a.entry); const sb = slotOf(b.entry);
    return SLOT_RANK[`${sa.side}:${sa.group}`] - SLOT_RANK[`${sb.side}:${sb.group}`] || a.entry.order - b.entry.order || a.index - b.index;
  }), [descs, config]);

  const drop = (targetId: string): void => {
    const target = rows.find((r) => r.d.id === targetId);
    if (dragId && target && dragId !== targetId) place(dragId, { anchor: target.entry.anchor, group: target.entry.group, beforeId: targetId });
    setDragId(null); setOverId(null);
  };
  const onHandleKey = (id: string) => (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    step(id, e.key === 'ArrowUp' ? -1 : 1, () => true);
  };

  return (
    <div>
      <div className="st-title">Tool window icons</div>
      <div className="sb-note">Checked windows show their icon in the stripe. Every window stays available through Alt+N, View ▸ Tool Windows, Find Action and the “⋯” button. You can also right-click the stripe.</div>
      <div className="sb-presets">
        {PRESET_IDS.map((p) => <Button key={p} title={PRESETS[p].description} onClick={() => applyPreset(p)}>{PRESETS[p].title}</Button>)}
        <Button onClick={showAll}>Show All</Button>
        <Button onClick={resetToDefault}>Reset to default</Button>
      </div>
      <div className="sb-list" role="table" aria-label="Tool windows">
        <div className="sb-row" data-head="true" role="row">
          <span /><span /><span>Tool window</span><span>Shortcut</span><span>Category</span><span>Placement</span>
        </div>
        {rows.map((r) => (
          <div
            key={r.d.id}
            className="sb-row"
            role="row"
            data-hidden={shown.has(r.d.id) ? undefined : 'true'}
            data-drop={overId === r.d.id && dragId !== r.d.id ? 'true' : undefined}
            onDragOver={(e: DragEvent) => { if (dragId) { e.preventDefault(); setOverId(r.d.id); } }}
            onDrop={(e: DragEvent) => { e.preventDefault(); drop(r.d.id); }}
          >
            <span
              className="sb-handle" role="button" tabIndex={0} draggable aria-label={`Reorder ${r.d.title} (drag, or Up/Down arrows)`} title="Drag to reorder"
              onDragStart={(e: DragEvent) => { setDragId(r.d.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.d.id); }}
              onDragEnd={() => { setDragId(null); setOverId(null); }}
              onKeyDown={onHandleKey(r.d.id)}
            >⋮⋮</span>
            <Checkbox checked={shown.has(r.d.id)} onChange={(v) => setShown(r.d.id, v)} label={<span className="sr-only">Show {r.d.title} in sidebar</span>} />
            <span className="sb-name"><UiIcon name={r.d.icon} size={15} />{r.d.title}</span>
            <span className="sb-key">{getKeybindingLabel(`toolWindow.toggle.${r.d.id}`) ?? (r.d.shortcutIndex !== undefined ? `Alt+${r.d.shortcutIndex}` : '—')}</span>
            <span className="sb-cat">{r.d.category}</span>
            <Select
              aria-label={`Placement of ${r.d.title}`}
              options={PLACEMENT_OPTIONS}
              value={placementOf(r.entry)}
              onChange={(v) => { const p = PLACEMENTS.find((x) => x.id === (v as PlacementId)); if (p) place(r.d.id, { anchor: p.anchor, group: p.group }); }}
            />
          </div>
        ))}
      </div>
      {hasWorkspace && (
        <>
          <div className="st-title" style={{ marginTop: 14 }}>This workspace</div>
          <div className="sb-note">{overridden ? 'This workspace uses its own set of sidebar icons (changes above apply to it).' : 'This workspace uses the app-wide sidebar.'}</div>
          <div className="sb-presets">
            <Button onClick={() => setOverride(new Set(shown))}>Use current icons for this workspace only</Button>
            <Button disabled={!overridden && !getOverride()} onClick={clearOverride}>Use app-wide sidebar</Button>
          </div>
        </>
      )}
    </div>
  );
}
