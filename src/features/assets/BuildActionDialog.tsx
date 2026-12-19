import { useEffect, useState } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { notify } from '@/state/notifications.store';
import { Dialog } from '@/ui/Dialog';
import { Select } from '@/ui/Select';
import type { AssetItem } from './assetModel';
import { applyBuildActionToFile, globSuggestions, planBuildAction, type BuildActionRequest, type BuildPlan, type TargetAction } from './buildAction';

const ACTIONS: { value: TargetAction; label: string }[] = [
  { value: 'Resource', label: 'Resource (embedded in the assembly, pack URI works)' },
  { value: 'Content', label: 'Content (copied next to the exe)' },
  { value: 'EmbeddedResource', label: 'EmbeddedResource (manifest resource)' },
  { value: 'None', label: 'None (not included – SDK default)' },
];

/** Edits `Resource/Content/EmbeddedResource/None` through the format-preserving MSBuild editor, with a diff preview. */
export function editBuildAction(projectPath: string, sdk: boolean, assets: AssetItem[], initial: TargetAction = 'Resource'): Promise<boolean | undefined> {
  return showDialog<boolean>((close) => <Body projectPath={projectPath} sdk={sdk} assets={assets} initial={initial} close={close} />);
}

function Body({ projectPath, sdk, assets, initial, close }: { projectPath: string; sdk: boolean; assets: AssetItem[]; initial: TargetAction; close(v?: boolean): void }) {
  const first = assets[0];
  const [action, setAction] = useState<TargetAction>(initial);
  const [copy, setCopy] = useState<'PreserveNewest' | 'Always' | ''>('PreserveNewest');
  const suggestions = assets.length === 1 ? globSuggestions(first.rel) : [];
  const [scope, setScope] = useState<string>(suggestions[0] ?? '');
  const [plan, setPlan] = useState<BuildPlan | null>(null);
  const req: BuildActionRequest = { patterns: assets.length === 1 ? [scope || first.rel] : assets.map((a) => a.rel), action, copy: action === 'Content' ? copy : '', sdk };

  useEffect(() => {
    let dead = false;
    void planBuildAction(projectPath, req, first.rel).then((p) => !dead && setPlan(p));
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action, copy, scope]);

  const apply = async (): Promise<void> => {
    const r = await applyBuildActionToFile(projectPath, req);
    if (!r.ok) return void notify({ kind: 'error', title: 'Build action', message: r.error ?? 'Edit failed' });
    notify({ kind: 'success', title: 'Build action', message: r.changed ? `Set to ${action}.` : 'Nothing to change.', timeoutMs: 3000 });
    close(true);
  };

  return (
    <Dialog open title={assets.length === 1 ? `Build action – ${first.name}` : `Build action – ${assets.length} files`} width={620} onClose={() => close()}
      buttons={[{ id: 'c', label: 'Cancel', onClick: () => close() }, { id: 'ok', label: 'Apply', primary: true, disabled: !plan?.ok || plan.removed === plan.added, onClick: () => void apply() }]}>
      <div className="as-dlg">
        <label>Build action</label>
        <Select value={action} options={ACTIONS} onChange={(v) => setAction(v as TargetAction)} aria-label="Build action" />
        {action === 'Content' && (<><label>Copy to output directory</label><Select value={copy} options={[{ value: 'PreserveNewest', label: 'PreserveNewest' }, { value: 'Always', label: 'Always' }, { value: '', label: '(do not copy)' }]} onChange={(v) => setCopy(v as typeof copy)} aria-label="CopyToOutputDirectory" /></>)}
        {suggestions.length > 0 && (<><label>Applies to</label><Select value={scope} options={suggestions.map((s) => ({ value: s, label: s === suggestions[0] ? `${s} (this file)` : `${s} (glob)` }))} onChange={setScope} aria-label="Scope" /></>)}
        {sdk && action !== 'None' && <p className="as-note">SDK-style WPF projects treat images and fonts as <code>None</code> by default, so a <code>&lt;None Remove=…&gt;</code> line is written next to the new item (the same pair Visual Studio writes).</p>}
        {action === 'None' && <p className="as-note">Removes the explicit item; the file falls back to the SDK default (<code>None</code>: not part of the build output).</p>}
        <label>Change to {projectPath.split(/[\\/]/).pop()}</label>
        {plan && !plan.ok && <div className="as-err">{plan.error}</div>}
        {plan?.ok && <pre className="as-diff">{plan.removed.split('\n').filter(Boolean).map((l) => `- ${l.trim()}`).join('\n')}{plan.removed.trim() ? '\n' : ''}{plan.added.split('\n').filter(Boolean).map((l) => `+ ${l.trim()}`).join('\n') || (plan.removed ? '' : '(no change)')}</pre>}
        {plan?.ok && <div className="as-note">Effective build action after the change: <b>{plan.effective}</b></div>}
      </div>
    </Dialog>
  );
}
