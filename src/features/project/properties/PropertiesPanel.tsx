import { useEffect, useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { debounce } from '@/core/async';
import { docEvents } from '@/features/editor/service/documents';
import { DotnetService } from '@/features/dotnet/service';
import { useSetting } from '@/features/settings/api';
import { dirname, join, normalizeKey } from '@/platform/path';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { PROPERTY_BY_NAME } from '../msbuildxml/catalog/properties';
import { FALLBACK_TFMS } from '../msbuildxml/catalog/items';
import { useProjects } from '../projectStore';
import { FORM_PAGES, OTHER_PAGES, joinList, splitList, validationHints, type FieldDef } from './fields';
import { currentTfms, effectiveValue, usePropsEditor } from './store';
import { AdvancedPage, DependenciesPage, ItemsPage, SolutionPage } from './pages';
import { LaunchPage } from './LaunchPage';
import './properties.css';

function useOptions(): string[] {
  const [tfms, setTfms] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    void DotnetService.supportedTfms().then((l) => {
      const base = l.length ? l : [...FALLBACK_TFMS];
      const modern = base.filter((t) => /^net\d+\.0$/.test(t) && parseInt(t.slice(3), 10) >= 6);
      if (live) setTfms([...new Set([...base, ...modern.map((t) => `${t}-windows`), ...modern.map((t) => `${t}-windows10.0.19041.0`), 'net48', 'net472'])]);
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return tfms;
}

function Chips({ value, onChange, placeholder }: { value: string[]; onChange(v: string[]): void; placeholder?: string }) {
  const [text, setText] = useState('');
  const add = (): void => {
    const parts = text.split(/[;,\s]+/).filter(Boolean).filter((x) => !value.includes(x));
    if (parts.length) onChange([...value, ...parts]);
    setText('');
  };
  return (
    <div className="mp-chips">
      {value.map((c) => (
        <span key={c} className="mp-chip">{c}<button type="button" aria-label={`Remove ${c}`} onClick={() => onChange(value.filter((x) => x !== c))}>×</button></span>
      ))}
      <Input value={text} placeholder={placeholder ?? 'Add…'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ';') { e.preventDefault(); add(); } }} onBlur={add} />
    </div>
  );
}

function IconPreview({ projectDir, rel }: { projectDir: string; rel: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoke: string | null = null;
    let live = true;
    if (!rel) { setUrl(null); return; }
    void platform().fs.readBytes(join(projectDir, rel.replaceAll('\\', '/'))).then((b) => {
      if (!live || b.length > 600_000) return;
      revoke = URL.createObjectURL(new Blob([b as BlobPart], { type: 'image/x-icon' }));
      setUrl(revoke);
    }).catch(() => setUrl(null));
    return () => { live = false; if (revoke) URL.revokeObjectURL(revoke); };
  }, [projectDir, rel]);
  return url ? <img className="mp-icon" src={url} alt="" /> : null;
}

function Field({ def }: { def: FieldDef }) {
  const ctx = usePropsEditor((s) => s.ctx);
  const draft = usePropsEditor((s) => s.draft);
  const setDraft = usePropsEditor((s) => s.setDraft);
  const showProv = useSetting<boolean>('project.showProvenance');
  const tfmOptions = useOptions();
  const { value, origin } = effectiveValue(ctx, draft, def.prop);
  const own = ctx?.editor.getProperty(def.prop);
  const modified = def.prop in draft;
  const catalog = PROPERTY_BY_NAME.get(def.prop.toLowerCase());
  const inherited = origin.source === 'props' || origin.source === 'sdk';
  const commit = (v: string): void => {
    if (v === '') setDraft(def.prop, own !== undefined ? null : undefined);
    else setDraft(def.prop, v === own ? undefined : v);
  };
  const shown = modified ? (draft[def.prop] ?? '') : (own ?? '');
  const placeholder = inherited && value ? `${value}` : '';
  let control: React.ReactNode;
  if (def.kind === 'bool') {
    control = <Select value={shown} onChange={commit} options={[{ value: '', label: value ? `(not set — ${origin.source === 'unset' ? 'default' : value})` : '(not set)' }, { value: 'true', label: 'true' }, { value: 'false', label: 'false' }]} />;
  } else if (def.kind === 'enum') {
    const opts = [...(def.options ?? [])];
    if (shown && !opts.includes(shown)) opts.push(shown);
    control = <Select value={shown} onChange={commit} options={[{ value: '', label: value ? `(not set — ${value})` : '(not set)' }, ...opts.map((o) => ({ value: o, label: o }))]} />;
  } else if (def.kind === 'chips') {
    control = <Chips value={splitList(shown)} onChange={(l) => commit(joinList(l))} placeholder={placeholder} />;
  } else if (def.kind === 'tfms') {
    const sel = currentTfms(ctx, draft);
    const all = [...new Set([...tfmOptions, ...sel])];
    const toggle = (t: string, on: boolean): void => {
      const next = on ? [...sel, t] : sel.filter((x) => x !== t);
      const orig = currentTfms(ctx, {});
      setDraft('@tfms', next.join(';') === orig.join(';') ? undefined : joinList(next));
    };
    control = (
      <div className="mp-tfms">
        {all.map((t) => <Checkbox key={t} checked={sel.includes(t)} onChange={(on) => toggle(t, on)} label={t} />)}
        <Input placeholder="Custom TFM, Enter to add" onKeyDown={(e) => { const v = e.currentTarget.value.trim(); if (e.key === 'Enter' && v) { toggle(v, true); e.currentTarget.value = ''; } }} />
      </div>
    );
  } else {
    control = (
      <div className="mp-row">
        <Input value={shown} placeholder={placeholder} onChange={(e) => commit(e.target.value)} />
        {def.prop === 'ApplicationIcon' && ctx && <IconPreview projectDir={dirname(ctx.path)} rel={shown || (value ?? '')} />}
        {def.kind === 'path' && (
          <Button onClick={() => void platform().dialog.pickFile({ title: def.label }).then((p: string | null) => { if (p && ctx) commit(p.replaceAll('\\', '/').replace(`${dirname(ctx.path).replaceAll('\\', '/')}/`, '')); })}>Browse…</Button>
        )}
      </div>
    );
  }
  const badge = ((): string | null => {
    if (!showProv || def.kind === 'tfms' || modified) return null;
    if (origin.source === 'props') return `from ${origin.file?.split('/').pop() ?? 'Directory.Build.props'}`;
    if (origin.source === 'sdk') return 'SDK default';
    if (origin.source === 'conditional') return `conditional: ${origin.condition ?? ''}`.slice(0, 60);
    return null;
  })();
  return (
    <div className="mp-field" data-modified={modified || undefined}>
      <label className="mp-label">{modified && <span className="mp-dot" title="Modified" />}{def.label}</label>
      <div className="mp-control">
        {control}
        <div className="mp-meta">
          {badge && <span className="mp-badge" data-src={origin.source}>{badge}</span>}
          {origin.source === 'props' && !modified && <button type="button" className="mp-link" onClick={() => setDraft(def.prop, origin.value ?? '')}>Override here</button>}
          {origin.source === 'conditional' && <span className="mp-badge" data-src="conditional">not editable here</span>}
          <span className="mp-hint">{def.hint ?? catalog?.doc ?? ''}</span>
          {own !== undefined && <button type="button" className="mp-link" onClick={() => usePropsEditor.getState().viewXml(def.prop)}>XML</button>}
        </div>
      </div>
    </div>
  );
}

function FormPages() {
  const page = usePropsEditor((s) => s.page);
  const search = usePropsEditor((s) => s.search).trim().toLowerCase();
  const pages = useMemo(() => {
    if (!search) return FORM_PAGES.filter((p) => p.id === page);
    return FORM_PAGES.map((p) => ({ ...p, fields: p.fields.filter((f) => `${f.label} ${f.prop} ${f.keywords ?? ''} ${f.hint ?? ''}`.toLowerCase().includes(search)) })).filter((p) => p.fields.length);
  }, [page, search]);
  if (!pages.length) return <div className="mp-empty">No matching settings.</div>;
  return <>{pages.map((p) => <section key={p.id}>{search && <h3>{p.title}</h3>}{p.fields.map((f) => <Field key={f.prop} def={f} />)}</section>)}</>;
}

export default function PropertiesPanel() {
  const path = usePropsEditor((s) => s.path);
  const ctx = usePropsEditor((s) => s.ctx);
  const loading = usePropsEditor((s) => s.loading);
  const page = usePropsEditor((s) => s.page);
  const draft = usePropsEditor((s) => s.draft);
  const search = usePropsEditor((s) => s.search);
  const st = usePropsEditor.getState;
  const refs = useProjects((s) => s.refs);
  const startup = useProjects((s) => s.startupProject);
  const dirty = Object.keys(draft).length;

  useEffect(() => { if (!st().path) { const target = startup ?? refs[0]?.path; if (target) st().open(target); } }, [refs, startup, st]);
  useEffect(() => {
    if (!path) return;
    const key = normalizeKey(path);
    const re = debounce(() => void st().reload(), 500);
    return docEvents.contentChanged.event((d) => { if (d.key === key) re(); });
  }, [path, st]);

  const hints = useMemo(() => {
    if (!ctx) return [];
    return validationHints((p) => effectiveValue(ctx, draft, p).value, !!ctx.sdk);
  }, [ctx, draft]);
  const isForm = FORM_PAGES.some((p) => p.id === page);

  if (!path) return <div className="mp-empty">Open a solution or project, then choose Properties… on a project.</div>;
  return (
    <div className="mp-root">
      <div className="mp-head">
        <Select aria-label="Project" value={path} onChange={(v) => st().open(v)} options={refs.map((r) => ({ value: r.path, label: r.name }))} />
        <Input className="mp-search" placeholder="Search settings" value={search} onChange={(e) => st().setSearch(e.target.value)} />
        <span className="mp-spacer" />
        {loading && <span className="mp-hint">loading…</span>}
        <Button onClick={() => st().viewXml()}>View XML</Button>
        <Button disabled={!dirty} onClick={() => st().revert()}>Revert</Button>
        <Button variant="primary" disabled={!dirty || !!ctx?.parseError} onClick={() => void st().apply()}>{dirty ? `Apply (${dirty})` : 'Apply'}</Button>
      </div>
      {ctx?.parseError && <div className="mp-warn">The project file is not well-formed XML ({ctx.parseError}). The visual editor is read-only; use View XML.</div>}
      {!!hints.length && isForm && <div className="mp-hints">{hints.map((h) => <div key={h}>⚠ {h}</div>)}</div>}
      <div className="mp-body">
        <nav className="mp-nav" aria-label="Pages">
          {[...FORM_PAGES, ...OTHER_PAGES].map((p) => <button key={p.id} type="button" data-on={page === p.id && !search} onClick={() => { st().setSearch(''); st().setPage(p.id); }}>{p.title}</button>)}
        </nav>
        <div className="mp-page">
          {(isForm || search) && <FormPages />}
          {!search && page === 'dependencies' && <DependenciesPage />}
          {!search && page === 'items' && <ItemsPage />}
          {!search && page === 'launch' && <LaunchPage />}
          {!search && page === 'advanced' && <AdvancedPage />}
          {!search && page === 'solution' && <SolutionPage />}
        </div>
      </div>
    </div>
  );
}
