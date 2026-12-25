import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';
import { notify } from '@/state/notifications.store';
import { Dialog } from '@/ui/Dialog';
import { Button } from '@/ui/Button';
import { ChildWindow } from '@/ui/ChildWindow';
import { UiIcon } from '@/ui/icons/UiIcon';
import { overlayDoc } from '@/ui/overlayDoc';
import { IS_NATIVE } from '@/shell/NativeTitleBar';
import { IconButton } from '@/ui/IconButton';
import { showMenuBelow } from '@/ui/menuStore';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { confirmDialog } from '@/features/project/dialogs';
import { coerce, exportSettings, importSettings, resetAllSettings, resetCategory, resetSetting, setSetting } from './api';
import { useSettingsDialog } from './dialogStore';
import { DraftContext, type DraftApi, type DraftEntry } from './draft';
import { buildTree, definitionsForPath, getDefinition, getPage, listDefinitions, listPages, type PageNode } from './registry';
import { Mark, SettingsGroups } from './SettingsForm';
import { pathKey, type SettingDefinition } from './types';
import './settings.css';

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
const lazyPages = new Map<string, LazyExoticComponent<ComponentType>>();
function pageComponent(id: string, load: () => Promise<{ default: ComponentType }>): LazyExoticComponent<ComponentType> {
  let c = lazyPages.get(id);
  if (!c) { c = lazy(load); lazyPages.set(id, c); }
  return c;
}

const haystack = (d: SettingDefinition): string => `${d.key} ${d.title} ${d.description ?? ''} ${d.category.join(' ')} ${d.group ?? ''}`.toLowerCase();
const matches = (text: string, tokens: string[]): boolean => tokens.every((t) => text.includes(t));

function PageView({ path }: { path: string[] }) {
  const page = getPage(path);
  const defs = definitionsForPath(path);
  const Custom = page?.load ? pageComponent(pathKey(path), page.load) : null;
  return (
    <div className="st-page">
      <h2 className="st-page-title">{path.join(' › ')}</h2>
      {Custom && (
        <ErrorBoundary label={`${path[path.length - 1]} settings`}>
          <Suspense fallback={<div className="st-note">Loading…</div>}><Custom /></Suspense>
        </ErrorBoundary>
      )}
      {(page?.showForm ?? true) && <SettingsGroups defs={defs} />}
      {!Custom && defs.length === 0 && <div className="st-note">Select a sub-page in the tree.</div>}
    </div>
  );
}

function SearchResults({ tokens, query, onOpen }: { tokens: string[]; query: string; onOpen(p: string[]): void }) {
  const defs = listDefinitions().filter((d) => matches(haystack(d), tokens)).slice(0, 200);
  const pages = listPages().filter((p) => matches(`${p.title} ${p.path.join(' ')} ${(p.keywords ?? []).join(' ')}`.toLowerCase(), tokens));
  const groups = new Map<string, SettingDefinition[]>();
  for (const d of defs) groups.set(pathKey(d.category), [...(groups.get(pathKey(d.category)) ?? []), d]);
  if (defs.length === 0 && pages.length === 0) return <div className="st-page"><div className="st-note">Nothing found for “{query}”.</div></div>;
  return (
    <div className="st-page">
      <h2 className="st-page-title">Search results</h2>
      {pages.map((p) => <button key={pathKey(p.path)} className="st-link" onClick={() => onOpen(p.path)}>Open page: <Mark text={p.path.join(' › ')} query={query} /></button>)}
      {Array.from(groups.entries()).map(([id, list]) => (
        <section key={id} className="st-section">
          <h3 className="st-section-title"><button className="st-link" onClick={() => onOpen(list[0].category)}><Mark text={list[0].category.join(' › ')} query={query} /></button></h3>
          {list.map((d) => <SettingsGroups key={d.key} defs={[{ ...d, group: undefined }]} />)}
        </section>
      ))}
    </div>
  );
}

function Tree({ nodes, selected, expanded, onToggle, onSelect, visible }: { nodes: PageNode[]; selected: string; expanded: Set<string>; onToggle(id: string): void; onSelect(n: PageNode): void; visible: Set<string> | null }) {
  const flat: { n: PageNode; depth: number }[] = [];
  const walk = (list: PageNode[], depth: number): void => {
    for (const n of list) {
      if (visible && !visible.has(n.id)) continue;
      flat.push({ n, depth });
      if (n.children.length && (expanded.has(n.id) || visible)) walk(n.children, depth + 1);
    }
  };
  walk(nodes, 0);
  return (
    <div
      className="st-tree"
      role="tree"
      aria-label="Settings categories"
      tabIndex={0}
      onKeyDown={(e) => {
        const i = flat.findIndex((f) => f.n.id === selected);
        const go = (j: number): void => { const f = flat[Math.max(0, Math.min(flat.length - 1, j))]; if (f) { e.preventDefault(); onSelect(f.n); } };
        if (e.key === 'ArrowDown') go(i + 1);
        else if (e.key === 'ArrowUp') go(i - 1);
        else if (e.key === 'ArrowRight' && i >= 0 && flat[i].n.children.length && !expanded.has(selected)) { e.preventDefault(); onToggle(selected); }
        else if (e.key === 'ArrowLeft' && i >= 0 && expanded.has(selected)) { e.preventDefault(); onToggle(selected); }
      }}
    >
      {flat.map(({ n, depth }) => (
        <div
          key={n.id}
          role="treeitem"
          aria-level={depth + 1}
          aria-selected={n.id === selected}
          aria-expanded={n.children.length ? expanded.has(n.id) || !!visible : undefined}
          className="st-node"
          data-selected={n.id === selected || undefined}
          style={{ paddingLeft: 8 + depth * 14 }}
          onClick={() => { onSelect(n); if (n.children.length && depth === 0) onToggle(n.id); }}
        >
          <span className="st-caret" onClick={(e) => { e.stopPropagation(); if (n.children.length) onToggle(n.id); }}>{n.children.length ? (expanded.has(n.id) || visible ? '▾' : '▸') : ''}</span>
          {n.title}
        </div>
      ))}
    </div>
  );
}

export default function SettingsDialog() {
  const dlg = useSettingsDialog();
  const [windowFailed, setWindowFailed] = useState(false);
  const appValues = useSettings((s) => s.appValues);
  const wsValues = useSettings((s) => s.workspaceValues);
  const powerSave = useSettings((s) => s.values['system.powerSave'] === true);
  const hasWorkspace = useWorkspace((s) => s.kind !== 'none');
  const [draft, setDraft] = useState<Record<string, DraftEntry>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [query, setQuery] = useState(dlg.query);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(buildTree().map((n) => n.id)));
  const tree = useMemo(() => buildTree(), []);
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const selectedId = pathKey(dlg.page);

  const underlying = useCallback((key: string): unknown => (key in wsValues ? wsValues[key] : appValues[key]), [appValues, wsValues]);
  const api: DraftApi = useMemo(() => {
    const valueOf = (key: string): unknown => {
      const def = getDefinition(key);
      const e = draft[key];
      if (e) return e.reset ? def?.default : e.value;
      const raw = underlying(key);
      return def ? coerce(def, raw) : raw;
    };
    return {
      draft, query, focusKey: dlg.focusKey, hasWorkspace, powerSave, valueOf,
      isModified: (key) => { const def = getDefinition(key); return def ? !same(valueOf(key), def.default) : false; },
      isStaged: (key) => key in draft,
      scopeOf: (key) => draft[key]?.scope ?? (key in wsValues ? 'workspace' : 'app'),
      stage: (key, value, scope) => {
        const def = getDefinition(key);
        const err = def?.validate?.(value) ?? null;
        setErrors((p) => { const n = { ...p }; if (err) n[key] = err; else delete n[key]; return n; });
        setDraft((p) => ({ ...p, [key]: { value, reset: false, scope: scope ?? p[key]?.scope ?? (key in wsValues ? 'workspace' : 'app') } }));
      },
      stageReset: (key) => setDraft((p) => ({ ...p, [key]: { value: undefined, reset: true, scope: 'app' } })),
      errorOf: (key) => errors[key],
      navigate: (path) => { setQuery(''); useSettingsDialog.getState().show(path); },
    };
  }, [draft, query, dlg.focusKey, hasWorkspace, powerSave, errors, underlying, wsValues]);

  useEffect(() => { setDraft({}); setErrors({}); }, [dlg.open]);

  const apply = useCallback((): boolean => {
    if (Object.keys(errors).length) return false;
    for (const [key, e] of Object.entries(draft)) {
      if (e.reset) { resetSetting(key); continue; }
      if (e.scope === 'app') useSettings.getState().resetValue(key, 'workspace');
      setSetting(key, e.value, e.scope);
    }
    setDraft({});
    return true;
  }, [draft, errors]);

  const dirty = Object.keys(draft).length > 0;
  const ok = (): void => { if (apply()) dlg.close(); };

  const visible = useMemo(() => {
    if (tokens.length === 0) return null;
    const ids = new Set<string>();
    const add = (path: string[]): void => { for (let i = 1; i <= path.length; i++) ids.add(pathKey(path.slice(0, i))); };
    for (const d of listDefinitions()) if (matches(haystack(d), tokens)) add(d.category);
    for (const p of listPages()) if (matches(`${p.title} ${p.path.join(' ')} ${(p.keywords ?? []).join(' ')}`.toLowerCase(), tokens)) add(p.path);
    return ids;
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const menu = (anchor: HTMLElement): void => {
    showMenuBelow(anchor, [
      { id: 'export', label: 'Export Settings…', run: () => {
        const url = URL.createObjectURL(new Blob([exportSettings()], { type: 'application/json' }));
        const a = overlayDoc().createElement('a'); a.href = url; a.download = 'kekenik-settings.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      } },
      { id: 'import', label: 'Import Settings…', run: () => {
        const input = overlayDoc().createElement('input'); input.type = 'file'; input.accept = '.json,application/json';
        input.onchange = () => void input.files?.[0]?.text().then((t) => {
          try { const r = importSettings(t); notify({ kind: 'success', title: 'Settings imported', message: `${r.applied} applied${r.skipped.length ? `, ${r.skipped.length} skipped` : ''}.` }); }
          catch (err) { notify({ kind: 'error', title: 'Import failed', message: err instanceof Error ? err.message : String(err) }); }
        });
        input.click();
      } },
      { id: 'sep', label: '', separator: true },
      { id: 'reset-page', label: 'Reset This Page', run: () => { resetCategory(dlg.page); setDraft({}); } },
      { id: 'reset-all', label: 'Reset All Settings…', danger: true, run: () => void confirmDialog({ title: 'Reset all settings', message: 'Every setting returns to its default. Keymap overrides are kept. Continue?', confirmLabel: 'Reset' }).then((yes) => { if (yes) { resetAllSettings(); setDraft({}); } }) },
    ]);
  };

  if (!dlg.open) return null;
  const select = (n: PageNode): void => { useSettingsDialog.getState().show(n.path); };

  const buttons = [
        { id: 'cancel', label: 'Cancel', onClick: dlg.close },
        { id: 'apply', label: 'Apply', disabled: !dirty || Object.keys(errors).length > 0, onClick: () => void apply() },
        { id: 'ok', label: 'OK', primary: true, disabled: Object.keys(errors).length > 0, onClick: ok },
  ];
  const content = (
    <DraftContext.Provider value={api}>
      <div className="st-root" onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).matches('input[type=search]')) e.preventDefault(); }}>
        <aside className="st-side">
          <div className="st-search">
            <input className="input" type="search" autoFocus aria-label="Search settings" placeholder="Search settings" value={query} onChange={(e) => setQuery(e.target.value)} />
            <IconButton icon="more-v" title="Export, import, reset" size="sm" onClick={(e) => menu(e.currentTarget)} />
          </div>
          <Tree nodes={tree} selected={selectedId} expanded={expanded} visible={visible} onSelect={select} onToggle={(id) => setExpanded((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />
        </aside>
        <main className="st-main" key={tokens.length ? 'search' : selectedId}>
          {tokens.length ? <SearchResults tokens={tokens} query={query} onOpen={(p) => { setQuery(''); useSettingsDialog.getState().show(p); }} /> : <PageView path={dlg.page} />}
        </main>
      </div>
    </DraftContext.Provider>
  );

  if (!IS_NATIVE || windowFailed) {
    return (
      <Dialog open title="Settings" width={1020} onClose={dlg.close} buttons={buttons}>
        {content}
      </Dialog>
    );
  }

  return (
    <ChildWindow name="settings" title="Settings – Kekenik Code" width={1040} height={720} focusKey={dlg.seq} onClose={dlg.close} onFail={() => setWindowFailed(true)}>
      {(win) => (
        <div
          className="stw"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); dlg.close(); }
          }}
        >
          <header
            className="stw-title"
            onMouseDown={(e) => {
              if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
              if (e.detail === 2) win.toggleMaximize();
              else win.startDragging();
            }}
          >
            <span className="stw-name">Settings</span>
            <div className="winctl-group">
              <button className="winctl" aria-label="Minimize" onClick={win.minimize}><UiIcon name="minus" size={16} strokeWidth={1.4} /></button>
              <button className="winctl" aria-label={win.maximized ? 'Restore' : 'Maximize'} onClick={win.toggleMaximize}><UiIcon name={win.maximized ? 'restore' : 'maximize'} size={14} strokeWidth={1.4} /></button>
              <button className="winctl winctl-close" aria-label="Close" onClick={dlg.close}><UiIcon name="close" size={16} strokeWidth={1.4} /></button>
            </div>
          </header>
          <div className="stw-body">{content}</div>
          <footer className="stw-footer">
            {buttons.map((b) => <Button key={b.id} variant={b.primary ? 'primary' : 'default'} disabled={b.disabled} onClick={b.onClick}>{b.label}</Button>)}
          </footer>
        </div>
      )}
    </ChildWindow>
  );
}
