import { useEffect, useRef } from 'react';
import { FindField } from './FindField';
import { createPortal } from 'react-dom';
import { useLayout } from '@/state/layout.store';
import { useWorkspace } from '@/state/workspace.store';
import { EditorService } from '@/features/editor/service/EditorService';
import { PreviewPane } from '../PreviewPane';
import { closePopup } from '../popupStore';
import { SCOPES, ResultsList, Toggles } from './FindParts';
import { useFind } from './findStore';
import { requestReplace } from './replaceUi';
import { useFindRows } from './useFindUi';
import { Dropdown } from '@/ui/Select';

/** Find in Files / Replace in Files popup (Rider style). Results stream live; "Open in Find Window" continues in the tool window. */
export default function FindPopup({ replace, initial }: { replace: boolean; initial?: string }) {
  const o = useFind((s) => s.opts);
  const setOpts = useFind((s) => s.setOpts);
  const status = useFind((s) => s.status);
  const total = useFind((s) => s.total);
  const files = useFind((s) => s.fileCount);
  const error = useFind((s) => s.error);
  const sel = useFind((s) => s.sel);
  const { rows, active, setActive, listRef, open } = useFindRows();
  const input = useRef<HTMLTextAreaElement>(null);
  const root = useWorkspace((s) => s.root);
  const keep = useRef(false);

  useEffect(() => {
    const seed = initial ?? EditorService.activeEditor?.getModel()?.getValueInRange(EditorService.activeEditor.getSelection() ?? { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 });
    if (seed && !seed.includes('\n')) setOpts({ pattern: seed });
    input.current?.focus();
    input.current?.select();
    return () => { if (!keep.current) useFind.getState().cancel(); };
  }, [initial, setOpts]);
  useEffect(() => {
    const t = setTimeout(() => useFind.getState().run(), 150);
    return () => clearTimeout(t);
  }, [o.pattern, o.matchCase, o.words, o.regex, o.persian, o.mask, o.scope, o.directory, o.respectGitignore]);

  const toWindow = (): void => { keep.current = true; useFind.getState().run(); /* the debounced run is cancelled by unmount */ closePopup(); useLayout.getState().showToolWindow('find'); };
  const onKey = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter' && e.shiftKey) return; // line break in the field
    if (e.key === 'Escape') { e.preventDefault(); closePopup(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(rows.length - 1, active + 1)); listRef.current?.scrollToIndex(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(0, active - 1)); listRef.current?.scrollToIndex(active - 1); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); toWindow(); }
    else if (e.key === 'Enter') { e.preventDefault(); const r = rows[active]; if (r) { closePopup(); open(r); } else toWindow(); }
  };

  return createPortal(
    <div className="se-backdrop" onMouseDown={closePopup}>
      <div className="se fi" role="dialog" aria-label={replace ? 'Replace in Files' : 'Find in Files'} onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKey}>
        <div className="se-head"><span className="lp-title">{replace ? 'Replace in Files' : 'Find in Files'}</span><Toggles o={o} set={setOpts} /></div>
        <FindField inputRef={input} className="se-input" placeholder="Search text" value={o.pattern} onChange={(v) => setOpts({ pattern: v })} label="Find" />
        {replace ? <FindField className="se-input" placeholder="Replace with ($1 for regex groups)" value={o.replace} onChange={(v) => setOpts({ replace: v })} label="Replace" /> : null}
        <div className="fi-opts">
          <label>File mask <input className="fi-mini" value={o.mask} placeholder="*.cs,*.razor,!*.g.cs" spellCheck={false} onChange={(e) => setOpts({ mask: e.target.value })} /></label>
          <label>Scope <Dropdown className="fi-mini" value={o.scope} onChange={(e) => setOpts({ scope: e.target.value as typeof o.scope, directory: e.target.value === 'directory' && !o.directory ? root ?? '' : o.directory })}>{SCOPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Dropdown></label>
          {o.scope === 'directory' ? <input className="fi-mini wide" value={o.directory} placeholder="Directory path" onChange={(e) => setOpts({ directory: e.target.value })} /> : null}
          <label><input type="checkbox" checked={o.respectGitignore} onChange={(e) => setOpts({ respectGitignore: e.target.checked })} /> Respect .gitignore</label>
        </div>
        <div className="se-body">
          <div className="se-list fi-list">
            {error ? <div className="se-empty err">{error}</div> : rows.length ? <ResultsList rows={rows} active={active} onActive={setActive} onOpen={(r) => { closePopup(); open(r); }} listRef={listRef} /> : <div className="se-empty">{status === 'running' ? 'Searching…' : o.pattern ? 'No matches' : 'Type to search the workspace'}</div>}
          </div>
          <PreviewPane className="se-preview" path={sel?.path} line={sel?.line} column={sel?.col} length={sel?.len} />
        </div>
        <div className="se-foot">
          <span>{total.toLocaleString()} {total === 1 ? 'match' : 'matches'} in {files.toLocaleString()} {files === 1 ? 'file' : 'files'}{status === 'capped' ? ` (capped at ${o.maxResults.toLocaleString()})` : ''}{status === 'running' ? ' …' : ''}</span>
          <span className="se-spacer" />
          <button className="fi-btn" onMouseDown={(e) => e.preventDefault()} onClick={toWindow}>Open in Find Window <small>Ctrl+Enter</small></button>
          {replace ? <button className="fi-btn primary" disabled={!total || !o.pattern} onMouseDown={(e) => e.preventDefault()} onClick={() => { keep.current = true; closePopup(); useLayout.getState().showToolWindow('find'); requestReplace('all'); }}>Replace All…</button> : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
