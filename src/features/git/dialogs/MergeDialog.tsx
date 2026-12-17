import { useEffect, useState } from 'react';
import { decodeBytes } from '@/features/editor/io/encoding';
import { showDialog } from '@/features/project/dialogs';
import { join } from '@/platform/path';
import { platform } from '@/app/services';
import { Dialog } from '@/ui/Dialog';
import { currentRoot, getService } from '../controller';
import { runOp } from '../ops';
import { MiniEditor } from '../ui/MiniEditor';

interface Loaded {
  yours: string;
  theirs: string;
  result: string;
}

const dec = (b: Uint8Array | null): string => (b ? decodeBytes(b).text : '');

function MergeBody({ path, close }: { path: string; close(): void }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [result, setResult] = useState('');
  const [ver, setVer] = useState(0);

  useEffect(() => {
    const root = currentRoot();
    if (!root) return;
    const svc = getService();
    void Promise.all([svc.readFile(root, ':2', path), svc.readFile(root, ':3', path), platform().fs.readBytes(join(root, path)).catch(() => null)]).then(([y, t, w]) => {
      const d = { yours: dec(y), theirs: dec(t), result: dec(w) };
      setData(d);
      setResult(d.result);
    });
  }, [path]);

  const apply = async (): Promise<void> => {
    const root = currentRoot();
    if (!root) return;
    await platform().fs.writeBytes(join(root, path), new TextEncoder().encode(result));
    await runOp({ t: 'stage', paths: [path] }, { label: 'Mark resolved', success: `${path} resolved` });
    close();
  };
  const take = (t: string): void => {
    setResult(t);
    setVer((v) => v + 1);
  };

  return (
    <Dialog open title={`Merge: ${path}`} width={1100} onClose={close} buttons={[
      { id: 'y', label: 'Take Yours', onClick: () => data && take(data.yours) },
      { id: 't', label: 'Take Theirs', onClick: () => data && take(data.theirs) },
      { id: 'c', label: 'Cancel', onClick: close },
      { id: 'a', label: 'Apply and Mark Resolved', primary: true, disabled: !data || /^(<{7}|>{7}) /m.test(result), onClick: () => void apply() },
    ]}>
      {!data ? <p className="git-hint">Loading…</p> : (
        <div className="git-merge3">
          <div><div className="git-merge-label">Yours (current)</div><MiniEditor value={data.yours} path={path} readOnly /></div>
          <div><div className="git-merge-label">Result (editable — remove conflict markers)</div><MiniEditor value={result} path={path} onChange={setResult} version={ver} /></div>
          <div><div className="git-merge-label">Theirs (incoming)</div><MiniEditor value={data.theirs} path={path} readOnly /></div>
        </div>
      )}
      <p className="git-hint">Three-pane view: Result starts from the working file; “Apply” is disabled while conflict markers remain.</p>
    </Dialog>
  );
}

export function showMergeDialog(path: string): Promise<void> {
  return showDialog<void>((close) => <MergeBody path={path} close={() => close()} />).then(() => undefined);
}
