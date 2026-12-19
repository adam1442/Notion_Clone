import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { useGroups } from '@/features/editor/service/groupsStore';
import { usePowerSaveOn } from '@/features/resources/powerSave';
import { fileIndex } from '@/features/project/fileIndex';
import { confirmDialog } from '@/features/project/dialogs';
import { useSetting } from '@/features/settings/api';
import { basename, dirname } from '@/platform/path';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { menuSeparator, showMenuBelow } from '@/ui/menuStore';
import { UiIcon } from '@/ui/icons/UiIcon';
import { ALL_OPTIONS, PAGES, optionsOfPage, searchOptions, type OptDef } from './catalog';
import { promptText } from './ecDialogs';
import { countMatches, effectiveFor, type Origin } from './ecEffective';
import { applyPresetFlow, createForSolutionFlow, importFlow } from './ecFlows';
import { addSection, deleteSection, duplicateSection, effectiveEntries, moveSection, parseEc, renameSection, setRoot, type EcDoc, type EcEntry } from './ecModel';
import { PRESETS } from './ecPresets';
import { isEditorConfigPath, useEcFile, useEcView } from './ecStore';
import { validateEc, type EcIssue } from './ecValidate';
import { OptionRow } from './OptionRow';

const NamingPage = lazy(() => import('./NamingPage'));
const AnalyzerPage = lazy(() => import('./AnalyzerPage'));

const GLOB_SUGGESTIONS = ['*', '*.cs', '*.{cs,vb}', '*.{xaml,axaml}', '*.{csproj,props,targets}', '*.resx', 'tests/**.cs', '*.{json,yml,yaml}'];
const OPT_ENTRY_NONE = new Map<string, EcEntry>();

function useTarget(): [string, (v: string) => void] {
  const [target, setTarget] = useState<string>(() => useGroups.getState().mru.find((p) => !isEditorConfigPath(p)) ?? '');
  return [target, setTarget];
}

function useEffective(target: string, text: string, enabled: boolean): Map<string, Origin> | null {
  const [map, setMap] = useState<Map<string, Origin> | null>(null);
  useEffect(() => {
    if (!enabled || !target) { setMap(null); return; }
    let dead = false;
    const t = setTimeout(() => {
      void (async () => {
        try {
          if (!(await platform().fs.stat(target))) return void (dead || setMap(null));
          const m = await effectiveFor(target);
          if (!dead) setMap(m);
        } catch { if (!dead) setMap(null); }
      })();
    }, 300);
    return () => { dead = true; clearTimeout(t); };
  }, [target, text, enabled]);
  return map;
}

function useMatchCounts(doc: EcDoc, selected: number, dir: string, all: boolean): Record<string, number | null> {
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const key = doc.sections.map((s) => s.glob).join('\n');
  useEffect(() => {
    const flag = { cancelled: false };
    const globs = all ? doc.sections.map((s) => s.glob) : doc.sections[selected] ? [doc.sections[selected].glob] : [];
    void (async () => {
      for (const g of globs) {
        const n = await countMatches(g, dir, flag);
        if (flag.cancelled) return;
        setCounts((c) => ({ ...c, [g]: n }));
      }
    })();
    return () => { flag.cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, selected, dir, all]);
  return counts;
}

type PageKey = (typeof PAGES)[number]['id'];

export default function EditorConfigEditor({ path }: { path: string }) {
  const file = useEcFile(path);
  const doc = useMemo(() => parseEc(file.text), [file.text]);
  const hintUnknown = useSetting<boolean>('editorconfig.hintUnknownKeys');
  const showPreviews = useSetting<boolean>('editorconfig.showPreviews');
  const showEffective = useSetting<boolean>('editorconfig.showEffective');
  const countAll = useSetting<boolean>('editorconfig.countMatches');
  const powerSave = usePowerSaveOn();
  const [sel, setSel] = useState(0);
  const [page, setPage] = useState<PageKey>('general');
  const [query, setQuery] = useState('');
  const [targetPath, setTarget] = useTarget();
  const [showIssues, setShowIssues] = useState(false);

  const issues = useMemo(() => validateEc(doc, { hintUnknown }), [doc, hintUnknown]);
  const idx = Math.max(0, Math.min(sel, doc.sections.length - 1));
  const section = doc.sections[idx];
  const glob = section ? section.glob : null;
  const entries = useMemo(() => (section ? effectiveEntries(section) : OPT_ENTRY_NONE), [section]);
  const origins = useEffective(targetPath, file.text, showEffective);
  const counts = useMatchCounts(doc, idx, dirname(path), countAll && !powerSave);
  const errLines = useMemo(() => {
    const m = new Map<number, string>();
    for (const i of issues) if (i.level === 'error' && !m.has(i.line)) m.set(i.line, i.message);
    return m;
  }, [issues]);
  const apply = file.apply;
  const run = (fn: (t: string) => string): void => void apply(fn);

  if (file.error) return <div className="ec-root"><div className="ec-empty">{file.error}</div></div>;

  const toRaw = (line?: number): void => {
    useEcView.getState().set(path, false);
    if (line !== undefined) setTimeout(() => EditorService.revealLine(path, line + 1), 60);
  };
  const addSec = async (): Promise<void> => {
    const g = await promptText({ title: 'Add section', label: 'File glob (the text inside [ ])', ok: 'Add', suggestions: GLOB_SUGGESTIONS, validate: (v) => (v.includes(']') ? 'Cannot contain “]”' : null) });
    if (!g) return;
    await apply((t) => addSection(t, g));
    setSel(doc.sections.length);
  };
  const dupSec = async (): Promise<void> => {
    if (!section) return;
    const g = await promptText({ title: 'Duplicate section', label: 'Glob of the copy', initial: section.glob, ok: 'Duplicate', suggestions: GLOB_SUGGESTIONS });
    if (!g) return;
    await apply((t) => duplicateSection(t, idx, g));
    setSel(idx + 1);
  };
  const renSec = async (): Promise<void> => {
    if (!section) return;
    const g = await promptText({ title: 'Rename section', label: 'Glob', initial: section.glob, ok: 'Rename', suggestions: GLOB_SUGGESTIONS });
    if (g) run((t) => renameSection(t, idx, g));
  };
  const delSec = async (): Promise<void> => {
    if (!section) return;
    if (await confirmDialog({ title: 'Delete section', message: `Delete [${section.glob}] with its ${section.entries.length} setting(s) and the comments directly above it?`, confirmLabel: 'Delete' })) {
      await apply((t) => deleteSection(t, idx));
      setSel(Math.max(0, idx - 1));
    }
  };
  const move = (d: -1 | 1): void => {
    if (!doc.sections[idx + d]) return;
    run((t) => moveSection(t, idx, d));
    setSel(idx + d);
  };
  const presetMenu = (el: Element): void => showMenuBelow(el, [
    ...PRESETS.map((p) => ({ id: p.id, label: p.title, run: () => void applyPresetFlow(p, apply) })),
    menuSeparator('s1'),
    { id: 'import', label: 'Import from another .editorconfig…', run: () => void importFlow(apply) },
    { id: 'create', label: 'Create .editorconfig for this solution…', run: () => void createForSolutionFlow().then((p) => p && void EditorService.openFile(p)) },
  ]);

  const searching = query.trim().length > 0;
  const rows = (list: OptDef[]) => list.map((o) => {
    const e = entries.get(o.key.toLowerCase());
    return <OptionRow key={o.key} opt={o} glob={glob} entry={e} origin={origins?.get(o.key.toLowerCase())} targetName={targetPath ? basename(targetPath) : ''} showPreview={showPreviews} invalid={e ? errLines.get(e.line) ?? null : null} apply={run} />;
  });
  const grouped = (list: OptDef[]) => {
    const groups = new Map<string, OptDef[]>();
    for (const o of list) groups.set(o.group, [...(groups.get(o.group) ?? []), o]);
    return [...groups].map(([g, items]) => <section key={g} className="ec-group"><h4>{g}</h4>{rows(items)}</section>);
  };
  const levelIcon = (i: EcIssue): string => (i.level === 'error' ? '⛔' : i.level === 'warning' ? '⚠' : 'ℹ');
  const errors = issues.filter((i) => i.level === 'error').length;

  return (
    <div className="ec-root">
      <div className="ec-toolbar">
        <Checkbox checked={!!doc.root?.value} onChange={(v) => run((t) => setRoot(t, v))} label={<span title="root = true stops the search for parent .editorconfig files">root = true</span>} />
        <Button onClick={(e) => presetMenu(e.currentTarget)}>Presets ▾</Button>
        <Button onClick={() => void importFlow(apply)}>Import…</Button>
        <Input className="ec-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all options…" aria-label="Search options" />
        <span className="ec-grow" />
        <label className="ec-target" title="The effective value and its origin are shown for this file">
          Effective for
          <Input list="ec-files" value={targetPath} onChange={(e) => setTarget(e.target.value)} placeholder="path of a file" aria-label="File to resolve" />
          <FileList query={targetPath} />
        </label>
        <button type="button" className={`ec-pill ${errors ? 'bad' : issues.length ? 'warn' : 'ok'}`} onClick={() => setShowIssues(!showIssues)}>{errors ? `${errors} error(s)` : issues.length ? `${issues.length} hint(s)` : 'valid'}</button>
        <Button onClick={() => toRaw()}>Raw text</Button>
      </div>
      <div className="ec-body">
        <aside className="ec-sections">
          <div className="ec-sec-bar">
            <button type="button" className="ec-icon" title="Add section" onClick={() => void addSec()}><UiIcon name="plus" size={14} /></button>
            <button type="button" className="ec-icon" title="Duplicate section" disabled={!section} onClick={() => void dupSec()}><UiIcon name="copy" size={14} /></button>
            <button type="button" className="ec-icon" title="Rename section" disabled={!section} onClick={() => void renSec()}><UiIcon name="pencil" size={14} /></button>
            <button type="button" className="ec-icon" title="Move up" disabled={idx < 1} onClick={() => move(-1)}><UiIcon name="arrow-up" size={14} /></button>
            <button type="button" className="ec-icon" title="Move down" disabled={!doc.sections[idx + 1]} onClick={() => move(1)}><UiIcon name="arrow-down" size={14} /></button>
            <button type="button" className="ec-icon" title="Delete section" disabled={!section} onClick={() => void delSec()}><UiIcon name="trash" size={14} /></button>
          </div>
          <div className="ec-sec-list" role="listbox" aria-label="Sections">
            {doc.sections.map((s, i) => (
              <button key={`${s.glob}:${i}`} type="button" role="option" aria-selected={i === idx} className={`ec-sec${i === idx ? ' on' : ''}`} onClick={() => setSel(i)}>
                <code>[{s.glob}]</code>
                <span className="ec-sec-meta">{s.entries.length} setting(s){counts[s.glob] !== undefined && counts[s.glob] !== null ? ` · ${counts[s.glob]} files` : ''}</span>
              </button>
            ))}
            {!doc.sections.length && <div className="ec-empty">No sections yet. Add <code>[*]</code> or <code>[*.cs]</code>, or apply a preset.</div>}
          </div>
          <div className="ec-note">“files” = indexed workspace files the glob matches. Edits keep comments, order and line endings.</div>
        </aside>
        <main className="ec-main">
          <nav className="ec-tabs" role="tablist">
            {PAGES.map((p) => <button key={p.id} type="button" role="tab" aria-selected={!searching && page === p.id} className={`ec-tab${!searching && page === p.id ? ' on' : ''}`} onClick={() => { setQuery(''); setPage(p.id); }}>{p.title}</button>)}
          </nav>
          {glob === null && !searching && <div className="ec-empty">Add a section on the left to start editing options.</div>}
          <div className="ec-page">
            {searching ? (
              <>
                <div className="ec-note">{searchOptions(query).length} of {ALL_OPTIONS.length} options match “{query}” – edits go to [{glob ?? '—'}].</div>
                {rows(searchOptions(query).slice(0, 80))}
              </>
            ) : page === 'naming' ? (
              <Suspense fallback={null}><NamingPage sec={section} glob={glob} apply={run} /></Suspense>
            ) : page === 'analyzers' ? (
              <Suspense fallback={null}><AnalyzerPage sec={section} glob={glob} apply={run} /></Suspense>
            ) : (
              grouped(optionsOfPage(page))
            )}
          </div>
          {showIssues && (
            <div className="ec-issuebox">
              {issues.length === 0 && <div className="ec-dim">No problems found.</div>}
              {issues.map((i, k) => <button key={k} type="button" className={`ec-issue ${i.level}`} onClick={() => toRaw(i.line)}>{levelIcon(i)} line {i.line + 1}: {i.message}</button>)}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function FileList({ query }: { query: string }) {
  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2 || /[\\/]/.test(q) && q.length > 60) return [];
    const out: string[] = [];
    for (const f of fileIndex.files()) {
      if (f.toLowerCase().includes(q)) out.push(fileIndex.absolute(f));
      if (out.length >= 30) break;
    }
    return out;
  }, [query]);
  return <datalist id="ec-files">{items.map((p) => <option key={p} value={p} />)}</datalist>;
}
