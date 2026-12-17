import { rafCoalesce } from '@/core/observe';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { basename } from '@/platform/path';
import { Splitter } from '@/ui/Splitter';
import { getDocState } from '../service/documents';
import { EditorService } from '../service/EditorService';
import { groupsActions, useGroups, type LayoutNode } from '../service/groupsStore';
import { saveDoc } from '../service/saveService';
import { useCloseConfirm, useEditorUi } from '../service/uiState';
import { GroupView } from './GroupView';
import '../ui/editor.css';

type SplitNode = Extract<LayoutNode, { kind: 'split' }>;

function SplitView({ node }: { node: SplitNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [total, setTotal] = useState(0);
  const horizontal = node.dir === 'row';
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (): void => setTotal(horizontal ? el.clientWidth : el.clientHeight);
    measure();
    const ro = new ResizeObserver(rafCoalesce(measure));
    ro.observe(el);
    return () => ro.disconnect();
  }, [horizontal]);
  const first = Math.round(total * node.ratio);
  return (
    <div ref={ref} className={`kk-split ${node.dir}`}>
      <div className="kk-split-pane" style={total ? { flex: `0 0 ${first}px` } : { flex: '1 1 0' }}>
        <LayoutView node={node.a} />
      </div>
      {total > 0 && (
        <Splitter
          orientation={horizontal ? 'vertical' : 'horizontal'}
          value={first}
          min={160}
          max={Math.max(161, total - 160)}
          defaultValue={Math.round(total / 2)}
          onChange={(v) => groupsActions.setRatio(node.id, v / total)}
          ariaLabel="Resize editor groups"
        />
      )}
      <div className="kk-split-pane" style={{ flex: '1 1 0' }}>
        <LayoutView node={node.b} />
      </div>
    </div>
  );
}

function LayoutView({ node }: { node: LayoutNode }) {
  return node.kind === 'leaf' ? <GroupView groupId={node.groupId} /> : <SplitView node={node} />;
}

function GoToLine() {
  const open = useEditorUi((s) => s.goToLineOpen);
  const [value, setValue] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) {
      setValue('');
      input.current?.focus();
    }
  }, [open]);
  if (!open) return null;
  const close = (): void => {
    useEditorUi.setState({ goToLineOpen: false });
    EditorService.activeEditor?.focus();
  };
  const go = (): void => {
    const ed = EditorService.activeEditor;
    const m = /^\s*(\d+)(?:\s*[:,]\s*(\d+))?\s*$/.exec(value);
    if (ed && m) {
      const line = Math.min(Number(m[1]), ed.getModel()?.getLineCount() ?? 1);
      ed.setPosition({ lineNumber: Math.max(1, line), column: m[2] ? Number(m[2]) : 1 });
      ed.revealLineInCenter(line);
    }
    close();
  };
  return (
    <div className="kk-goto" role="dialog" aria-label="Go to line">
      <input
        ref={input}
        value={value}
        placeholder="Line[:column]"
        onChange={(e) => setValue(e.target.value)}
        onBlur={close}
        onKeyDown={(e) => {
          if (e.key === 'Enter') go();
          else if (e.key === 'Escape') close();
          e.stopPropagation();
        }}
      />
    </div>
  );
}

/** Save / Don't Save / Cancel for unsaved changes (Rider wording). */
function CloseConfirm() {
  const req = useCloseConfirm((s) => s.request);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    btn.current?.focus();
  }, [req]);
  if (!req) return null;
  const names = req.paths.map((p) => basename(p));
  return (
    <div className="kk-modal-backdrop" onKeyDown={(e) => e.key === 'Escape' && req.resolve('cancel')}>
      <div className="kk-modal" role="alertdialog" aria-label="Unsaved changes">
        <h3>Save changes?</h3>
        <p>{names.length === 1 ? `“${names[0]}” has unsaved changes.` : `${names.length} files have unsaved changes: ${names.slice(0, 5).join(', ')}${names.length > 5 ? '…' : ''}`}</p>
        <div className="kk-modal-buttons">
          <button onClick={() => req.resolve('cancel')}>Cancel</button>
          <button onClick={() => req.resolve('discard')}>Don’t Save</button>
          <button ref={btn} className="primary" onClick={() => req.resolve('save')}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

/** The editor island body: group tree + overlays. Loaded lazily; Monaco itself loads inside each group. */
export default function EditorArea() {
  const layout = useGroups((s) => s.layout);
  useEffect(() => {
    EditorService.init();
  }, []);
  return (
    <div className="kk-editor-area">
      <LayoutView node={layout} />
      <GoToLine />
      <CloseConfirm />
    </div>
  );
}

export async function saveIfDirty(path: string): Promise<void> {
  if (getDocState(path)?.dirty) await saveDoc(path);
}
