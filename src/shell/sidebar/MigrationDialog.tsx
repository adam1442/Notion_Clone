import { useMemo, useRef, useState } from 'react';
import { useLayout } from '@/state/layout.store';
import { PRESET_IDS, PRESETS, computeShown, presetSet, type PresetId } from '@/state/sidebar';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { UiIcon } from '@/ui/icons/UiIcon';
import { toolWindows, useToolWindowRegistry } from '@/shell/toolWindows';

type Choice = 'keep' | PresetId | 'custom';

/** One-time “Customize your sidebar” dialog. Closing it (Esc / Keep current) never removes an icon. */
export default function MigrationDialog() {
  const descs = useToolWindowRegistry((s) => s.items);
  const finish = useLayout((s) => s.finishMigration);
  const initial = useRef<Set<string> | null>(null);
  if (!initial.current) initial.current = computeShown(toolWindows.list(), useLayout.getState().stripeConfig, null);
  const current = initial.current;
  const [choice, setChoice] = useState<Choice>('keep');
  const [checked, setChecked] = useState<Set<string>>(() => new Set(current));

  const pick = (c: Choice): void => {
    setChoice(c);
    if (c === 'keep') setChecked(new Set(current));
    else if (c !== 'custom') setChecked(presetSet(c, descs));
  };
  const toggle = (id: string, on: boolean): void => {
    setChoice('custom');
    setChecked((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  };
  const keepCurrent = (): void => finish(null);
  const options = useMemo((): Array<{ id: Choice; title: string; text: string }> => [
    { id: 'keep', title: 'Keep current', text: `All ${current.size} icons stay in the stripe (nothing is removed).` },
    ...PRESET_IDS.map((p) => ({ id: p as Choice, title: PRESETS[p].title, text: PRESETS[p].description })),
    { id: 'custom', title: 'Custom', text: 'Use the checklist below.' },
  ], [current.size]);

  return (
    <Dialog
      open
      title="Customize your sidebar"
      width={620}
      onClose={keepCurrent}
      buttons={[
        { id: 'keep', label: 'Keep Current', onClick: keepCurrent },
        { id: 'apply', label: 'Apply', primary: true, onClick: () => finish(checked) },
      ]}
    >
      <p className="sb-note">Too many icons? Choose which tool windows appear in the stripe. Hidden windows stay reachable with Alt+N, View ▸ Tool Windows, Find Action and the “⋯” button. Right-click the stripe at any time to change this.</p>
      <div className="sb-dlg-radios" role="radiogroup" aria-label="Sidebar layout">
        {options.map((o) => (
          <label key={o.id}>
            <input type="radio" name="sb-choice" checked={choice === o.id} onChange={() => pick(o.id)} />
            <span><b>{o.title}</b> — {o.text}</span>
          </label>
        ))}
      </div>
      <div className="sb-dlg-list" aria-label="Tool windows">
        {descs.map((d) => (
          <Checkbox key={d.id} checked={checked.has(d.id)} onChange={(v) => toggle(d.id, v)} label={<span className="sb-name"><UiIcon name={d.icon} size={14} />{d.title}</span>} />
        ))}
      </div>
    </Dialog>
  );
}
