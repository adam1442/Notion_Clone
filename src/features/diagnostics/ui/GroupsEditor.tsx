import { useState } from 'react';
import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { useWorkspace } from '@/state/workspace.store';
import { patchBlob, readLayer, useDiagConfig, type Layer } from '../config';
import { DEFAULT_GROUPS, OVERRIDE_LABELS, SETTING_KEYS as K, type GroupDef, type GroupRule, type SevName } from '../types';
import { Section } from './controls';

const SEV_OPTIONS = [{ value: 'default', label: 'Default severity' }, ...(['error', 'warning', 'info', 'hint'] as const).map((s) => ({ value: s, label: `Force ${OVERRIDE_LABELS[s]}` }))];
const parseCodes = (text: string): string[] => [...new Set(text.split(/[\s,;]+/).map((c) => c.trim()).filter(Boolean))];

function clean(rule: GroupRule, def: GroupDef): GroupRule | undefined {
  const out: GroupRule = {};
  if (rule.hidden) out.hidden = true;
  if (rule.severity) out.severity = rule.severity;
  if (rule.codes && rule.codes.join(',') !== def.codes.join(',')) out.codes = rule.codes;
  return Object.keys(out).length ? out : undefined;
}

function GroupRow({ def, layer, rule }: { def: GroupDef; layer: Layer; rule: GroupRule | undefined }) {
  const codes = rule?.codes ?? def.codes;
  const [draft, setDraft] = useState<string | null>(null);
  const write = (next: GroupRule): void => patchBlob(K.groups, def.id, clean(next, def), layer);
  return (
    <div className="st-row" data-modified={rule ? 'true' : undefined}>
      <span className="st-dot" />
      <div className="st-body">
        <div className="st-title">{def.title}{def.prefixes.length ? <span className="dx-chip">prefix {def.prefixes.join(', ')}*</span> : null}</div>
        <div className="st-desc">{def.description}</div>
        <div className="st-toolbar">
          <Select aria-label={`${def.title} visibility`} value={rule?.hidden ? 'hide' : 'show'} options={[{ value: 'show', label: 'Show' }, { value: 'hide', label: 'Hide in editor' }]} onChange={(v) => write({ ...rule, hidden: v === 'hide' })} />
          <Select aria-label={`${def.title} severity`} value={rule?.severity ?? 'default'} options={SEV_OPTIONS} onChange={(v) => write({ ...rule, severity: v === 'default' ? undefined : (v as SevName) })} />
        </div>
        {def.codes.length || rule?.codes ? (
          <textarea
            className="input st-area st-mono dx-codes-edit"
            rows={2}
            aria-label={`${def.title} codes`}
            value={draft ?? codes.join(', ')}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => { if (draft !== null) write({ ...rule, codes: parseCodes(draft) }); setDraft(null); }}
          />
        ) : null}
      </div>
      <button type="button" className="st-reset" disabled={!rule} title="Reset group" aria-label={`Reset ${def.title}`} onClick={() => patchBlob(K.groups, def.id, undefined, layer)}>↺</button>
    </div>
  );
}

/** Code groups (Nullable, Unused code, …): show/hide or force a severity; group rules apply before per-code overrides. */
export function GroupsEditor() {
  useDiagConfig(); // re-render when any layer changes
  const hasWorkspace = useWorkspace((s) => !!s.root);
  const [layer, setLayer] = useState<Layer>('app');
  const eff: Layer = hasWorkspace ? layer : 'app';
  const stored = readLayer(K.groups, eff) as Record<string, GroupRule> | undefined;
  return (
    <Section title="Groups" note="Group rules apply before per-code overrides (a per-code override always wins). The Nullable list is curated from the Roslyn CS86xx/CS87xx range and may not be exhaustive — edit it freely.">
      <div className="st-toolbar">
        <span>Edit rules for</span>
        <Select aria-label="Group scope" value={eff} options={[{ value: 'app', label: 'All workspaces (app)' }, { value: 'workspace', label: 'This workspace only' }]} onChange={(v) => setLayer(v === 'workspace' ? 'workspace' : 'app')} disabled={!hasWorkspace} />
        <Button variant="ghost" onClick={() => DEFAULT_GROUPS.forEach((g) => patchBlob(K.groups, g.id, undefined, eff))}>Reset all groups</Button>
      </div>
      {DEFAULT_GROUPS.map((def) => <GroupRow key={`${def.id}:${eff}`} def={def} layer={eff} rule={stored?.[def.id]} />)}
    </Section>
  );
}
