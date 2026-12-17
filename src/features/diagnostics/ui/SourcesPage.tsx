import { useState } from 'react';
import { Select } from '@/ui/Select';
import { useWorkspace } from '@/state/workspace.store';
import type { Layer } from '../config';
import { SETTING_KEYS as K } from '../types';
import { DefRow, Section } from './controls';

/** Settings ▸ Inspections & Diagnostics ▸ Sources & Filters. */
export function SourcesPage() {
  const hasWorkspace = useWorkspace((s) => !!s.root);
  const [layer, setLayer] = useState<Layer>('app');
  const eff: Layer = hasWorkspace ? layer : 'app';
  return (
    <div>
      <Section title="Sources" note="Raw diagnostics always stay in the store; sources are filtered by the marker pipeline, so toggling is instant and reversible.">
        <div className="st-toolbar">
          <span>Apply changes to</span>
          <Select aria-label="Scope" value={eff} options={[{ value: 'app', label: 'All workspaces (app)' }, { value: 'workspace', label: hasWorkspace ? 'This workspace only' : 'This workspace only (open a folder)' }]} onChange={(v) => setLayer(v === 'workspace' ? 'workspace' : 'app')} />
        </div>
        {[K.srcLsp, K.srcXaml, K.srcBuild, K.srcGit].map((k) => <DefRow key={k} k={k} layer={eff} />)}
      </Section>
      <Section title="Highlighting & limits">
        <DefRow k={K.level} layer={eff} />
        <DefRow k={K.maxPerFile} />
      </Section>
      <Section title="Problems window" note="By default the Problems window shows the raw diagnostics. Editor, tabs, Explorer decorations and counters use the filtered view.">
        <DefRow k={K.problemsFollow} />
        <DefRow k={K.problemsHints} />
      </Section>
    </div>
  );
}
