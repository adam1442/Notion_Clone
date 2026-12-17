import { useEffect, useRef, useState } from 'react';
import type { DiffSide } from '@/features/editor/service/diffStore';
import { DiffView } from '@/features/editor/ui/DiffView';
import { basename, dirname } from '@/platform/path';
import { Checkbox } from '@/ui/Checkbox';
import { IconButton } from '@/ui/IconButton';
import { sidesForRevisions } from '../diffSources';
import type { ChangedFile } from '../types';

interface Props {
  root: string;
  a: string;
  /** null = working tree */
  b: string | null;
  files: ChangedFile[];
  /** 'v': list above diff; 'h': list left of diff */
  layout?: 'v' | 'h';
}

const MAX_ROWS = 800;

/** Changed-files list with an embedded Monaco diff of the selected file (Log details, Compare, Stash). */
export function ChangedFilesView({ root, a, b, files, layout = 'v' }: Props) {
  const [sel, setSel] = useState<string | null>(null);
  const [sides, setSides] = useState<{ left: DiffSide; right: DiffSide } | null>(null);
  const [inline, setInline] = useState(false);
  const [ws, setWs] = useState(false);
  const seq = useRef(0);

  useEffect(() => setSel(files[0]?.path ?? null), [files]);

  useEffect(() => {
    const f = files.find((x) => x.path === sel);
    const mine = ++seq.current;
    if (!f) {
      setSides(null);
      return;
    }
    void sidesForRevisions(root, a, b, f).then((s) => {
      if (mine === seq.current) setSides(s);
    }).catch(() => mine === seq.current && setSides(null));
  }, [sel, files, root, a, b]);

  return (
    <div className={`git-cfv ${layout}`}>
      <div className="git-cfv-list" role="listbox" aria-label="Changed files">
        {files.slice(0, MAX_ROWS).map((f) => (
          <div key={f.path} role="option" aria-selected={sel === f.path} className="git-file-row" data-active={sel === f.path || undefined} onClick={() => setSel(f.path)} title={f.path}>
            <span className={`git-badge s-${f.status}`}>{f.status}</span>
            <span className="git-file-name" dir="auto">{basename(f.path)}</span>
            <span className="git-file-dir ellipsis" dir="auto">{dirname(f.path) === '.' || dirname(f.path) === '' ? '' : dirname(f.path)}</span>
            <span className="git-file-stat">{f.binary ? 'bin' : f.added !== null ? <><i className="add">+{f.added}</i> <i className="del">−{f.deleted}</i></> : ''}</span>
          </div>
        ))}
        {files.length > MAX_ROWS && <div className="git-dim pad">… {files.length - MAX_ROWS} more files not shown</div>}
        {files.length === 0 && <div className="git-dim pad">No changed files</div>}
      </div>
      <div className="git-cfv-diff">
        <div className="git-cfv-tools">
          <IconButton icon="structure" size="sm" title={inline ? 'Side-by-Side' : 'Inline'} active={inline} onClick={() => setInline((v) => !v)} />
          <Checkbox checked={ws} onChange={setWs} label="Ignore whitespace" />
        </div>
        {sides ? <DiffView left={sides.left} right={sides.right} sideBySide={!inline} ignoreWhitespace={ws} /> : <div className="git-dim pad">Select a file to see its diff</div>}
      </div>
    </div>
  );
}
