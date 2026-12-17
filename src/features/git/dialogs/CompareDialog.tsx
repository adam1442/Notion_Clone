import { useEffect, useState } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { Dialog } from '@/ui/Dialog';
import { getService } from '../controller';
import type { ChangedFile } from '../types';
import { ChangedFilesView } from '../ui/ChangedFilesView';

function CompareBody({ root, a, b, title, path, close }: { root: string; a: string; b: string | null; title: string; path?: string; close(): void }) {
  const [files, setFiles] = useState<ChangedFile[] | null>(null);
  useEffect(() => {
    void getService().diffFiles(root, a, b, path).then(setFiles).catch(() => setFiles([]));
  }, [root, a, b, path]);
  return (
    <Dialog open title={title} width={1100} onClose={close} buttons={[{ id: 'x', label: 'Close', primary: true, onClick: close }]}>
      <div className="git-compare">{files === null ? <div className="git-dim pad">Loading…</div> : <ChangedFilesView root={root} a={a} b={b} files={files} layout="h" />}</div>
    </Dialog>
  );
}

/** File list + diff between two revisions (b = null → working tree). Used by Compare with Branch/Revision and Stash Show. */
export function showCompareDialog(root: string, a: string, b: string | null, title: string, path?: string): void {
  void showDialog<void>((close) => <CompareBody root={root} a={a} b={b} title={title} path={path} close={() => close()} />);
}
