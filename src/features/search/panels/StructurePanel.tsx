import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { VirtualList, type VirtualListHandle } from '@/ui/VirtualList';
import { FileIcon } from '@/ui/icons/FileIcon';
import type { SymbolId } from '@/ui/icons/sprite';
import { IconButton } from '@/ui/IconButton';
import { debounce } from '@/core/async';
import { EditorService } from '@/features/editor/service/EditorService';
import { LspService, type LspSymbol } from '@/features/lsp/service';
import { MISS, extractPositions, prepareQuery, scoreText, toRanges } from '../fuzzy';
import { Hl } from '../Highlight';
import { inheritedMembers } from './inheritedMembers';
import { reportStructureHover } from '@/features/xaml/preview/bridge';
import { Dropdown } from '@/ui/Select';

type Sort = 'position' | 'alpha' | 'visibility';
export const useStructureUi = create<{ sort: Sort; fields: boolean; props: boolean; inherited: boolean; toSource: boolean; fromSource: boolean; set(p: Partial<{ sort: Sort; fields: boolean; props: boolean; inherited: boolean; toSource: boolean; fromSource: boolean }>): void }>((set) => ({
  sort: 'position', fields: true, props: true, inherited: false, toSource: false, fromSource: true, set: (p) => set(p),
}));

interface Flat { sym: LspSymbol; depth: number; hasKids: boolean; vis: number; /** Name of the base type an inherited row comes from. */ from?: string }
const visRank = (s: LspSymbol): number => { const t = `${s.detail ?? ''} ${s.name}`; return /\bpublic\b/.test(t) ? 0 : /\bprotected\b/.test(t) ? 1 : /\binternal\b/.test(t) ? 2 : /\bprivate\b/.test(t) || s.name.startsWith('_') ? 3 : 1; };
const badge = (v: number): string => ['+', '#', '~', '–'][v];

function flatten(syms: LspSymbol[], sort: Sort, fields: boolean, props: boolean, collapsed: Set<string>, filter: string, inh: Map<string, LspSymbol[]>): Flat[] {
  const q = prepareQuery(filter);
  const out: Flat[] = [];
  const keep = (s: LspSymbol): boolean => (fields || s.kind !== 8) && (props || s.kind !== 7);
  const visit = (list: LspSymbol[], depth: number): void => {
    const items = list.filter(keep).slice();
    if (sort === 'alpha') items.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'visibility') items.sort((a, b) => visRank(a) - visRank(b) || a.name.localeCompare(b.name));
    for (const s of items) {
      const match = q.length === 0 || scoreText(q, s.name) !== MISS;
      const before = out.length;
      if (match || q.length > 0) out.push({ sym: s, depth, hasKids: s.children.length > 0, vis: visRank(s) });
      if (s.children.length && (!collapsed.has(`${s.name}:${s.nameLine}`) || q.length > 0)) visit(s.children, depth + 1);
      if (q.length > 0 && !match && out.length === before + 1) out.pop();
      const extra = inh.get(`${s.name}:${s.nameLine}`);
      if (extra && (!collapsed.has(`${s.name}:${s.nameLine}`) || q.length > 0)) {
        for (const e of extra.filter(keep)) if (q.length === 0 || scoreText(q, e.name) !== MISS) out.push({ sym: e, depth: depth + 1, hasKids: false, vis: visRank(e), from: e.containerName });
      }
    }
  };
  visit(syms, 0);
  return out;
}

/** Structure tool window: document symbols of the active editor. Mounted only while visible, so it never computes in the background. */
export default function StructurePanel() {
  const ui = useStructureUi();
  const [path, setPath] = useState<string | null>(EditorService.activePath);
  const [syms, setSyms] = useState<LspSymbol[]>([]);
  const [filter, setFilter] = useState('');
  const [inh, setInh] = useState<Map<string, LspSymbol[]>>(new Map());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [active, setActive] = useState(0);
  const ref = useRef<VirtualListHandle>(null);

  useEffect(() => {
    const sub = EditorService.onDidChangeActive(() => setPath(EditorService.activePath));
    return sub;
  }, []);
  useEffect(() => {
    let dead = false;
    if (!path) return setSyms([]);
    const load = (): void => void LspService.documentSymbols(path).then((s) => !dead && setSyms(s)).catch(() => undefined);
    load();
    const reload = debounce(load, 600);
    const m = EditorService.getDocument(path)?.model;
    const d = m?.onDidChangeContent(() => reload());
    return () => { dead = true; reload.cancel?.(); d?.dispose(); };
  }, [path]);

  useEffect(() => {
    let dead = false;
    if (!ui.inherited || !path || syms.length === 0) { setInh((m) => (m.size ? new Map() : m)); return; }
    void inheritedMembers(path, syms, () => !dead).then((m) => !dead && setInh(m)).catch(() => undefined);
    return () => { dead = true; };
  }, [ui.inherited, path, syms]);

  const rows = useMemo(() => flatten(syms, ui.sort, ui.fields, ui.props, collapsed, filter, inh), [syms, ui.sort, ui.fields, ui.props, collapsed, filter, inh]);
  const goto = useCallback((i: number): void => {
    const s = rows[i]?.sym;
    if (s && path) void EditorService.openFile(s.path ?? path, { line: s.nameLine, column: s.nameColumn });
  }, [rows, path]);

  useEffect(() => {
    if (!ui.fromSource) return;
    const ed = EditorService.activeEditor;
    const d = ed?.onDidChangeCursorPosition((e) => {
      let best = -1;
      rows.forEach((r, i) => { if (r.sym.startLine <= e.position.lineNumber && r.sym.endLine >= e.position.lineNumber && (best < 0 || r.depth >= rows[best].depth)) best = i; });
      if (best >= 0) { setActive(best); ref.current?.scrollToIndex(best); }
    });
    return () => d?.dispose();
  }, [ui.fromSource, rows, path]);

  const q = prepareQuery(filter);
  const render = useCallback((i: number) => {
    const r = rows[i];
    if (!r) return null;
    const key = `${r.sym.name}:${r.sym.nameLine}`;
    return (
      <div className="se-row" style={{ paddingLeft: r.depth * 14 }} onMouseEnter={() => reportStructureHover(path, r.sym.nameLine, r.sym.nameColumn)} onMouseLeave={() => reportStructureHover(null)} onDoubleClick={() => goto(i)} onMouseDown={() => { if (useStructureUi.getState().toSource) setTimeout(() => goto(i), 0); }}>
        <span style={{ width: 14, cursor: 'pointer', color: 'var(--text-2)' }} onMouseDown={(e) => { if (r.hasKids) { e.stopPropagation(); setCollapsed((c) => { const n = new Set(c); if (n.has(key)) n.delete(key); else n.add(key); return n; }); } }}>{r.hasKids ? (collapsed.has(key) ? '▸' : '▾') : ''}</span>
        <FileIcon symbol={r.sym.spriteKind as SymbolId} />
        <span className="se-title" style={r.from ? { opacity: 0.65, fontStyle: 'italic' } : undefined}><Hl text={r.sym.name} ranges={q.length ? toRanges(extractPositions(q, r.sym.name)) : undefined} /></span>
        {r.sym.detail ? <span className="se-detail">{r.sym.detail}</span> : null}
        {r.from ? <span className="se-detail" title="Inherited from">↑ {r.from}</span> : null}
        <span className="se-spacer" />
        <span className="st-badge" title="Accessibility">{badge(r.vis)}</span>
      </div>
    );
  }, [rows, goto, collapsed, q, path]);

  return (
    <div className="st">
      <div className="st-bar">
        <input className="fw-input" placeholder="Filter members" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter structure" />
        <Dropdown className="fi-mini" value={ui.sort} onChange={(e) => ui.set({ sort: e.target.value as Sort })} aria-label="Sort"><option value="position">By position</option><option value="alpha">Alphabetically</option><option value="visibility">By visibility</option></Dropdown>
        <label className="fi-chk"><input type="checkbox" checked={ui.fields} onChange={(e) => ui.set({ fields: e.target.checked })} /> Fields</label>
        <label className="fi-chk"><input type="checkbox" checked={ui.props} onChange={(e) => ui.set({ props: e.target.checked })} /> Properties</label>
        <label className="fi-chk" title="Show non-private members of base types (type hierarchy of the language server)"><input type="checkbox" checked={ui.inherited} onChange={(e) => ui.set({ inherited: e.target.checked })} /> Inherited</label>
        <label className="fi-chk"><input type="checkbox" checked={ui.toSource} onChange={(e) => ui.set({ toSource: e.target.checked })} /> Autoscroll to Source</label>
        <label className="fi-chk"><input type="checkbox" checked={ui.fromSource} onChange={(e) => ui.set({ fromSource: e.target.checked })} /> Autoscroll from Source</label>
        <IconButton icon="refresh" title="Refresh" size="sm" onClick={() => path && void LspService.documentSymbols(path).then(setSyms)} />
      </div>
      <div className="st-list">
        {rows.length ? <VirtualList ref={ref} count={rows.length} rowHeight={24} ariaLabel="Structure" renderRow={render} activeIndex={active} onActiveIndexChange={setActive} onActivate={goto} /> : <div className="se-empty">{path ? 'No structure available' : 'No file is open'}</div>}
      </div>
    </div>
  );
}
