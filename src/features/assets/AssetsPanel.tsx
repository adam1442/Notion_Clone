import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { useFileIndexState } from '@/features/project/fileIndex';
import { useProjects } from '@/features/project/projectStore';
import { useSetting } from '@/features/settings/api';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { menuSeparator, showContextMenu, type MenuItem } from '@/ui/menuStore';
import { UiIcon } from '@/ui/icons/UiIcon';
import { ASSET_MIME, copyText, deleteAsset, findUsages, imageTag, insertIntoXaml, packUri, projectCtx, relUri, renameAsset, sourceFor, type ProjectCtx, type UsageHit } from './assetActions';
import { scanAssets, type AssetItem, type AssetKind } from './assetModel';
import { editBuildAction } from './BuildActionDialog';
import { installAssetDrop, type AssetDragPayload } from './drop';
import { fmtSize } from './imageInfo';
import { promptRename } from './RenameDialog';
import { getThumb, type ThumbResult } from './thumbs';
import './assets.css';
import { observeResize } from '@/ui/observers';

const ROW = 36;
type Filter = 'all' | AssetKind | 'excluded';
const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'image', label: 'Images' }, { id: 'svg', label: 'SVG' }, { id: 'font', label: 'Fonts' }, { id: 'other', label: 'Other' }, { id: 'excluded', label: 'Not in Build' }];
const notInBuild = (a: AssetItem): boolean => (a.kind !== 'other') && (a.action === 'None' || a.action === 'Excluded');

function Thumb({ a, size }: { a: AssetItem; size: number }) {
  const [t, setT] = useState<ThumbResult | null>(null);
  useEffect(() => {
    if (a.kind !== 'image' && a.kind !== 'svg') return;
    let dead = false;
    void getThumb(a.path, a.mtimeMs, size).then((r) => !dead && setT(r));
    return () => { dead = true; };
  }, [a.path, a.mtimeMs, a.kind, size]);
  if (a.kind === 'font') return <span className="as-glyph">Aa</span>;
  if (a.kind === 'other') return <span className="as-glyph"><UiIcon name="package" size={16} /></span>;
  if (!t) return <span className="as-glyph dim" />;
  if ('skipped' in t) return <span className="as-glyph" title={t.skipped}>⚠</span>;
  return <img className="as-img" src={t.url} alt="" draggable={false} />;
}

export default function AssetsPanel() {
  const refs = useProjects((s) => s.refs);
  const models = useProjects((s) => s.models);
  const startup = useProjects((s) => s.startupProject);
  const indexState = useFileIndexState((s) => s.state);
  const sizePx = useSetting<number>('assets.thumbnailSize');
  const [projectPath, setProjectPath] = useState<string>('');
  const [items, setItems] = useState<AssetItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sel, setSel] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [usages, setUsages] = useState<UsageHit[] | null>(null);
  const [scroll, setScroll] = useState(0);
  const [height, setHeight] = useState(300);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => installAssetDrop(), []);
  const effective = projectPath || (startup && refs.some((r) => r.path === startup) ? startup : refs.find((r) => models[r.path.toLowerCase()]?.kind === 'wpf')?.path ?? refs[0]?.path ?? '');
  const ctx: ProjectCtx | null = effective ? projectCtx(effective) : null;

  useEffect(() => {
    if (!effective || !ctx) { setItems([]); return; }
    const flag = { cancelled: false };
    setBusy(true);
    void scanAssets(effective, ctx.sdk, flag).then((r) => { if (!flag.cancelled) { setItems(r); setBusy(false); } }).catch(() => setBusy(false));
    return () => { flag.cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effective, nonce, indexState, !!ctx]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = observeResize(el, () => setHeight(el.clientHeight));
    return () => ro.disconnect();
  }, []);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((a) => (filter === 'all' || (filter === 'excluded' ? notInBuild(a) : a.kind === filter)) && (!needle || a.rel.toLowerCase().includes(needle)));
  }, [items, q, filter]);
  const missing = useMemo(() => items.filter(notInBuild), [items]);
  const selected = items.find((a) => a.path === sel) ?? null;
  const start = Math.max(0, Math.floor(scroll / ROW) - 4);
  const end = Math.min(shown.length, Math.ceil((scroll + height) / ROW) + 4);

  const changeAction = useCallback(async (list: AssetItem[], initial: 'Resource' | 'Content' | 'EmbeddedResource' | 'None' = 'Resource') => {
    if (!ctx || !list.length) return;
    if (await editBuildAction(ctx.path, ctx.sdk, list, initial)) setNonce((n) => n + 1);
  }, [ctx]);

  const doUsages = async (a: AssetItem): Promise<void> => {
    if (!ctx) return;
    setUsages(null);
    const hits = await findUsages(ctx, a, new AbortController().signal).catch(() => []);
    setUsages(hits);
    if (!hits.length) notify({ kind: 'info', title: 'Assets', message: `No references to ${a.name} found.`, timeoutMs: 3000 });
  };
  const doRename = async (a: AssetItem): Promise<void> => {
    if (!ctx) return;
    const r = await promptRename(ctx, a);
    if (!r) return;
    const err = await renameAsset(ctx, a, r.name, r.update, r.hits);
    if (err) notify({ kind: 'error', title: 'Rename', message: err });
    setNonce((n) => n + 1);
  };
  const doInsert = (a: AssetItem): void => {
    const p = EditorService.activePath;
    if (ctx && p) insertIntoXaml(imageTag(sourceFor(p, a, ctx)));
    else notify({ kind: 'info', title: 'Assets', message: 'Open a XAML file first.' });
  };
  const menu = (a: AssetItem): MenuItem[] => !ctx ? [] : [
    { id: 'pack', label: 'Copy Pack URI', run: () => void copyText(packUri(a, ctx.assembly), 'Pack URI') },
    { id: 'rel', label: 'Copy Relative URI', run: () => void copyText(relUri(a), 'Relative URI') },
    { id: 'img', label: 'Insert as <Image Source="…"/>', run: () => doInsert(a) },
    menuSeparator('a1'),
    { id: 'ba', label: 'Build Action…', run: () => void changeAction([a], a.action === 'Content' ? 'Content' : 'Resource') },
    { id: 'use', label: 'Find Usages', run: () => void doUsages(a) },
    { id: 'ren', label: 'Rename…', run: () => void doRename(a) },
    menuSeparator('a2'),
    { id: 'open', label: 'Open in Editor', disabled: a.kind !== 'svg', run: () => void EditorService.openFile(a.path) },
    { id: 'reveal', label: 'Reveal in Explorer', run: () => void platform().system.revealInOsExplorer(a.path) },
    { id: 'del', label: 'Delete…', danger: true, run: () => void deleteAsset(ctx, a).then((ok) => ok && setNonce((n) => n + 1)) },
  ];

  if (!refs.length) return <div className="as-root"><div className="as-empty">Open a solution or project to browse its assets.</div></div>;
  return (
    <div className="as-root">
      <div className="as-bar">
        <Select value={effective} options={refs.map((r) => ({ value: r.path, label: r.name }))} onChange={(v) => { setProjectPath(v); setSel(null); }} aria-label="Project" />
        <Input className="as-filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter…" aria-label="Filter assets" />
        {FILTERS.map((f) => <button key={f.id} type="button" className={`as-chip${filter === f.id ? ' on' : ''}`} onClick={() => setFilter(f.id)}>{f.label}</button>)}
        <span className="as-grow" />
        <span className="as-count">{busy ? 'Scanning…' : `${shown.length} / ${items.length}`}</span>
        <Button onClick={() => setNonce((n) => n + 1)} title="Rescan"><UiIcon name="refresh" size={13} /></Button>
      </div>
      {ctx?.sdk && missing.length > 0 && (
        <div className="as-banner">
          {missing.length} image/font file(s) are <b>not part of the build</b>: SDK-style WPF projects default them to <code>None</code>, so <code>pack://</code> URIs fail at runtime.
          <Button onClick={() => void changeAction(missing, 'Resource')}>Include as Resource…</Button>
        </div>
      )}
      <div className="as-head"><span /><span>Name</span><span>Size</span><span>Dimensions</span><span>Build action</span></div>
      <div className="as-list" ref={box} onScroll={(e) => setScroll(e.currentTarget.scrollTop)}>
        <div style={{ height: shown.length * ROW, position: 'relative' }}>
          {shown.slice(start, end).map((a, i) => {
            const idx = start + i;
            const payload: AssetDragPayload = { rel: a.rel, projectPath: ctx?.path ?? '', assembly: ctx?.assembly ?? '' };
            return (
              <div key={a.path} className={`as-row${a.path === sel ? ' sel' : ''}`} style={{ top: idx * ROW, height: ROW }} draggable
                onDragStart={(e) => { e.dataTransfer.setData(ASSET_MIME, JSON.stringify(payload)); e.dataTransfer.setData('text/plain', relUri(a)); e.dataTransfer.effectAllowed = 'copy'; }}
                onClick={() => { setSel(a.path); setUsages(null); }} onDoubleClick={() => void platform().system.revealInOsExplorer(a.path)}
                onContextMenu={(e) => { setSel(a.path); showContextMenu(e, menu(a)); }}>
                <span className="as-th" style={{ width: Math.min(sizePx, ROW - 4), height: Math.min(sizePx, ROW - 4) }}><Thumb a={a} size={Math.min(sizePx, 64)} /></span>
                <span className="as-name" title={a.rel}>{a.name}<small>{a.rel.includes('/') ? a.rel.slice(0, a.rel.lastIndexOf('/')) : ''}</small></span>
                <span className="as-dim">{fmtSize(a.size)}</span>
                <span className="as-dim"><Dims a={a} /></span>
                <span><button type="button" className={`as-act ${a.action}${notInBuild(a) ? ' warn' : ''}`} onClick={(e) => { e.stopPropagation(); void changeAction([a], a.action === 'Content' ? 'Content' : 'Resource'); }} title={`${a.coverage}${a.copy ? ` · copy: ${a.copy}` : ''} – click to change`}>{a.action}{a.coverage === 'glob' ? ' (glob)' : ''}</button></span>
              </div>
            );
          })}
        </div>
        {!shown.length && !busy && <div className="as-empty">No assets match.</div>}
      </div>
      {selected && ctx && (
        <div className="as-detail">
          <div className="as-big"><Thumb a={selected} size={160} /></div>
          <div className="as-info">
            <div className="as-title">{selected.rel}</div>
            <code className="as-uri">{packUri(selected, ctx.assembly)}</code>
            <div className="as-btns">
              <Button onClick={() => void copyText(packUri(selected, ctx.assembly), 'Pack URI')}>Copy pack URI</Button>
              <Button onClick={() => void copyText(relUri(selected), 'Relative URI')}>Copy relative URI</Button>
              <Button onClick={() => doInsert(selected)}>Insert &lt;Image&gt;</Button>
              <Button onClick={() => void doUsages(selected)}>Find usages</Button>
              <Button onClick={() => void doRename(selected)}>Rename…</Button>
            </div>
            {usages && (
              <div className="as-hits">
                {usages.map((h) => <button key={`${h.path}:${h.line}`} type="button" className={`as-hit${h.strong ? '' : ' weak'}`} onClick={() => EditorService.revealLine(h.path, h.line)}><code>{h.path.split(/[\\/]/).slice(-2).join('/')}:{h.line}</code> {h.preview}</button>)}
                {!usages.length && <div className="as-note">No references.</div>}
              </div>
            )}
          </div>
        </div>
      )}
      <Checkbox checked={false} onChange={() => undefined} disabled label={<span className="as-note">Drag a row into a XAML editor to insert an Image.</span>} />
    </div>
  );
}

function Dims({ a }: { a: AssetItem }) {
  const [d, setD] = useState<string>('');
  useEffect(() => {
    if (a.kind !== 'image' && a.kind !== 'svg') return;
    let dead = false;
    void getThumb(a.path, a.mtimeMs, Math.min(64, 64)).then((r) => { if (!dead && !('skipped' in r) && r.dim) setD(`${Math.round(r.dim.w)} × ${Math.round(r.dim.h)}`); });
    return () => { dead = true; };
  }, [a.path, a.mtimeMs, a.kind]);
  return <>{d || (a.kind === 'font' ? 'font' : '')}</>;
}
