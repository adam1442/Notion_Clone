import { memo } from 'react';
import { useSplitPreview } from './split';
import type { LayoutMode } from './viewPrefs';

const LABEL: Record<LayoutMode, string> = { code: 'Code', split: 'Split', design: 'Design' };

/** Rider/VS-style `Code | Split | Design` segmented control, docked at the top-right of the editor body of a .xaml tab. */
export const LayoutSwitch = memo(function LayoutSwitch({ path, mode }: { path: string; mode: LayoutMode }) {
  const setMode = useSplitPreview((s) => s.setMode);
  return (
    <div className="xp-seg" role="tablist" aria-label="XAML editor layout">
      {(['code', 'split', 'design'] as LayoutMode[]).map((m) => (
        <button key={m} role="tab" aria-selected={mode === m} data-on={mode === m ? 1 : undefined} title={`${LABEL[m]} view`} onClick={() => setMode(path, m)}>{LABEL[m]}</button>
      ))}
    </div>
  );
});
