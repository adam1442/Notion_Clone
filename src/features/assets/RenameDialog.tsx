import { useEffect, useState } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { findUsages, type ProjectCtx, type UsageHit } from './assetActions';
import type { AssetItem } from './assetModel';

export interface RenameResult { name: string; update: boolean; hits: UsageHit[] }

/** Rename with a preview of the XAML / C# / project references found by text search (nothing is written before OK). */
export function promptRename(project: ProjectCtx, asset: AssetItem): Promise<RenameResult | undefined> {
  return showDialog<RenameResult>((close) => <Body project={project} asset={asset} close={close} />);
}

function Body({ project, asset, close }: { project: ProjectCtx; asset: AssetItem; close(v?: RenameResult): void }) {
  const [name, setName] = useState(asset.name);
  const [hits, setHits] = useState<UsageHit[] | null>(null);
  const [update, setUpdate] = useState(true);
  useEffect(() => {
    const ac = new AbortController();
    void findUsages(project, asset, ac.signal, 200).then(setHits).catch(() => setHits([]));
    return () => ac.abort();
  }, [project, asset]);
  const err = !name.trim() ? 'Enter a name' : /[\\/:*?"<>|]/.test(name) ? 'Invalid character' : name === asset.name ? 'Same name' : null;
  const strong = hits?.filter((h) => h.strong) ?? [];
  const weak = hits?.filter((h) => !h.strong) ?? [];
  return (
    <Dialog open title={`Rename ${asset.name}`} width={620} onClose={() => close()} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close() }, { id: 'ok', label: 'Rename', primary: true, disabled: !!err || hits === null, onClick: () => close({ name: name.trim(), update, hits: hits ?? [] }) }]}>
      <div className="as-dlg">
        <Input autoFocus value={name} invalid={!!err} onChange={(e) => setName(e.target.value)} aria-label="New file name" />
        {err && name !== asset.name && <span className="as-err">{err}</span>}
        {hits === null ? <div className="as-note">Searching references…</div> : (
          <>
            <Checkbox checked={update} onChange={setUpdate} disabled={!strong.length} label={`Update ${strong.length} reference(s) to “${asset.rel}” (XAML, C#, project files)`} />
            <div className="as-hits">
              {strong.slice(0, 60).map((h) => <div key={`${h.path}:${h.line}`}><code>{h.path.split(/[\\/]/).slice(-2).join('/')}:{h.line}</code> {h.preview}</div>)}
              {weak.length > 0 && <div className="as-note">{weak.length} more line(s) mention only the bare file name; they are <b>not</b> changed automatically.</div>}
              {!hits.length && <div className="as-note">No references found.</div>}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
