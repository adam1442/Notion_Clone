import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type MouseEvent } from 'react';
import { useWorkspace } from '@/state/workspace.store';
import { getSetting } from '@/features/settings/api';
import { normalizeKey } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { writeClipboard } from '@/ui/clipboard';
import { menuSeparator, showContextMenu, showMenuBelow, type MenuItem } from '@/ui/menuStore';
import { useResxNav, useResxView } from './customEditor';
import { designerClassName } from './designer';
import { generateDesignerFor } from './designerService';
import { suggestKey, uniqueKey, type KeyStyle } from './keys';
import { applyKeyRename, findKeyRefs } from './refs';
import { confirmBox, pickCulture, previewRename, promptKey } from './resxDialogs';
import { ResxGrid } from './ResxGrid';
import { exportCsv, parseClipboardTable, pickAndParseCsv } from './resxIo';
import { isMissing, useResxGroup, type Row } from './useResxGroup';
import './resx.css';

type Sort = 'file' | 'asc' | 'desc';

export default function ResxEditor({ path }: { path: string }) {
  const g = useResxGroup(path);
  const [filter, setFilter] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [sort, setSort] = useState<Sort>('file');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ name: string; key: number }>({ name: '', key: 0 });
  const root = useRef<HTMLDivElement>(null);
  const nav = useResxNav((s) => s.target);
  const cultures = g.cultures;
  const hasCultures = cultures.length > 1;

  const view = useMemo<Row[]>(() => {
    const q = filter.trim().toLowerCase();
    let list = g.rows.filter((r) => !q || r.name.toLowerCase().includes(q) || r.comment.toLowerCase().includes(q) || Object.values(r.values).some((v) => (v ?? '').toLowerCase().includes(q)));
    if (onlyMissing) list = list.filter((r) => cultures.some((c) => c && isMissing(r, c)));
    if (sort !== 'file') list = [...list].sort((a, b) => (sort === 'asc' ? 1 : -1) * a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    return list;
  }, [g.rows, filter, onlyMissing, sort, cultures]);

  useEffect(() => {
    if (!nav || g.loading || !g.info || !g.files.some((f) => normalizeKey(f.path) === normalizeKey(nav.path))) return;
    if (nav.onlyMissing !== undefined) setOnlyMissing(nav.onlyMissing);
    if (nav.name) { setSelected(new Set([nav.name])); setReveal((r) => ({ name: nav.name ?? '', key: r.key + 1 })); setFilter(''); }
    useResxNav.getState().go(null);
  }, [nav, g.loading, g.info, g.files]);

  const missingCounts = useMemo(() => cultures.filter(Boolean).map((c) => ({ c, n: g.rows.filter((r) => isMissing(r, c)).length })), [g.rows, cultures]);
  const names = useMemo(() => new Set(g.rows.map((r) => r.name)), [g.rows]);
  const className = g.info ? designerClassName(g.info.name) : 'Strings';

  const onSelect = useCallback((name: string, e: MouseEvent) => {
    if (e.shiftKey && anchor) {
      const a = view.findIndex((r) => r.name === anchor);
      const b = view.findIndex((r) => r.name === name);
      if (a >= 0 && b >= 0) { setSelected(new Set(view.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.name))); return; }
    }
    setAnchor(name);
    setSelected((s) => {
      if (e.ctrlKey || e.metaKey) { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n; }
      return new Set([name]);
    });
  }, [anchor, view]);

  const targets = (row?: Row): string[] => (row && !selected.has(row.name) ? [row.name] : [...selected]);

  const addRow = async (): Promise<void> => {
    const k = await promptKey({ title: 'Add resource', label: 'Key', initial: uniqueKey('NewKey', names), taken: names, ok: 'Add' });
    if (!k) return;
    g.addRows([{ name: k, values: { '': '' } }]);
    setFilter('');
    setSelected(new Set([k]));
    setReveal((r) => ({ name: k, key: r.key + 1 }));
  };
  const deleteRows = async (list: string[]): Promise<void> => {
    if (!list.length) return;
    if (await confirmBox('Delete resources', list.length === 1 ? `Delete “${list[0]}” from all cultures?` : `Delete ${list.length} entries from all cultures?`, 'Delete')) {
      g.removeRows(list);
      setSelected(new Set());
    }
  };
  const duplicate = (list: string[]): void => {
    const taken = new Set(names);
    const items = list.flatMap((n) => {
      const r = g.rows.find((x) => x.name === n);
      if (!r || r.readOnly) return [];
      const k = uniqueKey(`${n}Copy`, taken);
      taken.add(k);
      return [{ name: k, values: { ...r.values } as Record<string, string>, comment: r.comment }];
    });
    g.addRows(items);
    setSelected(new Set(items.map((i) => i.name)));
  };
  const rename = async (name: string): Promise<void> => {
    const k = await promptKey({ title: 'Rename resource', label: 'New Key', initial: name, taken: names, ok: 'Next' });
    if (!k || k === name) return;
    const ws = useWorkspace.getState();
    const rootDir = ws.root ?? '';
    let hits: Awaited<ReturnType<typeof findKeyRefs>> = [];
    if (rootDir) hits = await findKeyRefs(rootDir, className, name, k, new AbortController().signal).catch(() => []);
    const update = await previewRename({ oldKey: name, newKey: k, hits });
    if (!update) return;
    g.renameRow(name, k);
    if (update === 'update' && hits.length) {
      await new Promise((r) => setTimeout(r, 80)); // let React commit the rename so save() sees the new text
      await g.save();
      const n = await applyKeyRename(hits, className, name, k);
      notify({ kind: 'success', title: 'Key renamed', message: `${n} file(s) updated. Review with Local History if needed.`, timeoutMs: 4000 });
    }
    setSelected(new Set([k]));
  };
  const addCulture = async (): Promise<void> => {
    const c = await pickCulture(cultures);
    if (c && (await g.addCulture(c))) notify({ kind: 'info', title: `Culture ${c} added`, message: 'Missing translations are highlighted; use “Copy from neutral” to seed them.', timeoutMs: 3500 });
  };
  const doPaste = async (text: string): Promise<void> => {
    let t = parseClipboardTable(text);
    if (t[0]?.[0]?.toLowerCase() === 'name') t = t.slice(1);
    const items = t.filter((r) => (r[0] ?? '').trim()).map((r) => ({ name: r[0].trim(), values: Object.fromEntries(cultures.map((c, i) => [c, r[i + 1] ?? ''])), comment: r[cultures.length + 1] }));
    if (!items.length) { notify({ kind: 'info', title: 'Paste rows', message: 'Clipboard has no rows. Expected tab-separated columns: Name, one value per culture column, Comment.' }); return; }
    g.addRows(items);
    notify({ kind: 'success', title: 'Rows pasted', message: `${items.length} row(s) applied.`, timeoutMs: 2500 });
  };
  const onPaste = (e: ClipboardEvent): void => {
    const el = e.target as HTMLElement;
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return;
    e.preventDefault();
    void doPaste(e.clipboardData.getData('text/plain'));
  };
  const importCsv = async (): Promise<void> => {
    const r = await pickAndParseCsv(cultures);
    if (!r) return;
    g.addRows(r.rows);
    notify({ kind: r.rows.length ? 'success' : 'warning', title: 'CSV imported', message: `${r.rows.length} row(s)${r.ignoredColumns.length ? ` · ignored columns: ${r.ignoredColumns.join(', ')}` : ''}`, timeoutMs: 5000 });
  };
  const toggleXml = async (): Promise<void> => { await g.save(); useResxView.getState().setXml(path, true); };

  const rowMenu = (e: MouseEvent, row: Row, culture?: string): void => {
    const t = targets(row);
    const items: MenuItem[] = [
      { id: 'dup', label: 'Duplicate', disabled: row.readOnly, run: () => duplicate(t) },
      { id: 'ren', label: 'Rename… (with usage preview)', disabled: row.readOnly || t.length !== 1, run: () => void rename(row.name) },
      { id: 'del', label: t.length > 1 ? `Delete ${t.length} entries…` : 'Delete…', danger: true, run: () => void deleteRows(t) },
      menuSeparator('a'),
      ...(culture ? [{ id: 'cp', label: 'Copy Value from Neutral', disabled: !culture || row.readOnly, run: () => g.copyFromNeutral(culture, t) }] : []),
      ...(hasCultures ? cultures.filter(Boolean).map((c) => ({ id: `cp-${c}`, label: `Copy neutral → ${c} for selection`, disabled: row.readOnly, run: () => g.copyFromNeutral(c, t) })) : []),
      menuSeparator('b'),
      { id: 'cn', label: 'Copy Key', icon: 'copy', run: () => void writeClipboard(row.name) },
      { id: 'cc', label: 'Copy as ClassName.Key', run: () => void writeClipboard(`${className}.${row.name}`) },
    ];
    showContextMenu(e, items);
  };

  const menu = (el: HTMLElement, items: MenuItem[]): void => showMenuBelow(el, items);
  const strings = g.rows.filter((r) => !r.readOnly).length;

  return (
    <div ref={root} className="rx-root" tabIndex={-1} onPaste={onPaste} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); void g.save(); } }}>
      <div className="rx-toolbar">
        <Button onClick={() => void addRow()} disabled={!!g.error}>＋ Add</Button>
        <Button onClick={() => void deleteRows([...selected])} disabled={!selected.size}>Delete</Button>
        <Button onClick={() => duplicate([...selected])} disabled={!selected.size}>Duplicate</Button>
        <span className="rx-sep" />
        <Input className="rx-filter" placeholder="Filter name / value / comment" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter" />
        {hasCultures && <Checkbox checked={onlyMissing} onChange={setOnlyMissing} label="Only missing" />}
        <Button onClick={(e) => menu(e.currentTarget, [
          { id: 'f', label: 'File Order', checked: sort === 'file', run: () => setSort('file') },
          { id: 'a', label: 'Name A → Z', checked: sort === 'asc', run: () => setSort('asc') },
          { id: 'd', label: 'Name Z → A', checked: sort === 'desc', run: () => setSort('desc') },
        ])}>Sort ▾</Button>
        <span className="rx-sep" />
        <Button onClick={() => void addCulture()} disabled={!!g.error}>Add culture…</Button>
        <Button onClick={(e) => menu(e.currentTarget, [
          { id: 'imp', label: 'Import CSV / TSV…', run: () => void importCsv() },
          { id: 'exp', label: 'Export CSV…', run: () => void exportCsv(`${g.info?.dir ?? ''}/${g.info?.name ?? 'resources'}.csv`, g.rows, cultures) },
          { id: 'psv', label: 'Paste Rows from Clipboard (TSV / Excel)', run: () => void navigator.clipboard.readText().then(doPaste, () => notify({ kind: 'warning', title: 'Clipboard', message: 'Clipboard access was denied. Select a row header and press Ctrl+V instead.' })) },
        ])}>CSV ▾</Button>
        <Button onClick={(e) => menu(e.currentTarget, [
          { id: 'gen', label: 'Generate Designer (keep csproj setting)', run: () => void g.save().then(() => generateDesignerFor(path)) },
          { id: 'gi', label: 'Generate Designer · internal class', run: () => void g.save().then(() => generateDesignerFor(path, { access: 'internal', withMetadata: true })) },
          { id: 'gp', label: 'Generate Designer · public class', run: () => void g.save().then(() => generateDesignerFor(path, { access: 'public', withMetadata: true })) },
        ])}>Designer ▾</Button>
        <Button onClick={(e) => menu(e.currentTarget, [
          { id: 'm', label: 'Find Missing Translations (solution)…', run: () => void import('./reports').then((m) => m.showMissingReport()) },
          { id: 'u', label: 'Find Unused Resources (best-effort)…', run: () => void import('./reports').then((m) => m.showUnusedReport(g.info?.neutral)) },
        ])}>Reports ▾</Button>
        <span className="rx-grow" />
        <span className={`rx-state${g.dirty ? ' dirty' : ''}`}>{g.dirty ? (getSetting<boolean>('resx.autoSave') ? 'Saving…' : 'Unsaved') : 'Saved'}</span>
        <Button onClick={() => void g.save()} disabled={!g.dirty}>Save</Button>
        <Button onClick={() => void toggleXml()} title="Show the raw XML in the text editor">XML</Button>
      </div>
      {g.error ? (
        <div className="rx-fail"><p>{g.error}</p><Button onClick={() => void toggleXml()}>Open as XML</Button></div>
      ) : g.loading && !g.info ? (
        <div className="rx-fail">Loading…</div>
      ) : (
        <ResxGrid rows={view} cultures={cultures} selected={selected} reveal={reveal.name} revealKey={reveal.key} onSelect={onSelect} onValue={g.setValue} onComment={g.setComment} onRowMenu={rowMenu} />
      )}
      <div className="rx-status">
        <span>{strings} string(s) · {g.rows.length - strings} other · {view.length} shown</span>
        {missingCounts.map((m) => <span key={m.c} className={m.n ? 'warn' : 'ok'}>{m.c}: {m.n ? `${m.n} missing` : 'complete'}</span>)}
        <span className="rx-grow" />
        <span>Class: {className} · key style: {getSetting<KeyStyle>('resx.keyNaming')} · e.g. {suggestKey('Save changes', getSetting<KeyStyle>('resx.keyNaming'))}</span>
      </div>
    </div>
  );
}
