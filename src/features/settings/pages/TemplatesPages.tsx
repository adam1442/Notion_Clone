import { overlayDoc } from '@/ui/overlayDoc';
import { useEffect, useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { getLiveTemplates, getDefaultLiveTemplates, LIVE_TEMPLATES_STORE_KEY, setUserLiveTemplates, type LiveTemplate } from '@/features/editor/languages/snippets';
import { builtinTemplateText, getTemplateOverrides, setTemplateOverrides, templateText, TEMPLATES } from '@/features/project/templates/library';
import { renderText, type RenderContext } from '@/features/project/templates/render';

const TEMPLATE_OVERRIDES_KEY = 'templates.overrides';

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = overlayDoc().createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function LiveTemplatesPage() {
  const [user, setUser] = useState<LiveTemplate[]>([]);
  const [, bump] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<LiveTemplate>({ prefix: '', name: '', description: '', body: [] });
  useEffect(() => { void platform().store.get<LiveTemplate[]>(LIVE_TEMPLATES_STORE_KEY).then((l) => { if (Array.isArray(l)) setUser(l); }); }, []);
  const all = getLiveTemplates().sort((a, b) => a.prefix.localeCompare(b.prefix));
  const defaults = useMemo(() => new Set(getDefaultLiveTemplates().map((t) => t.prefix)), []);
  const save = (list: LiveTemplate[]): void => { setUserLiveTemplates(list); setUser(list); void platform().store.set(LIVE_TEMPLATES_STORE_KEY, list); bump((n) => n + 1); };
  const pick = (t: LiveTemplate): void => { setSelected(t.prefix); setForm({ ...t, body: [...t.body] }); };
  const isUser = (p: string): boolean => user.some((u) => u.prefix === p);
  return (
    <div>
      <div className="st-toolbar">
        <Button onClick={() => { setSelected('(new)'); setForm({ prefix: '', name: '', description: '', body: ['$0'] }); }}>New</Button>
        <Button onClick={() => download('kekenik-live-templates.json', JSON.stringify(user, null, 2))}>Export</Button>
        <Button onClick={() => {
          const input = overlayDoc().createElement('input'); input.type = 'file'; input.accept = '.json';
          input.onchange = () => void input.files?.[0]?.text().then((t) => {
            try {
              const list = JSON.parse(t) as LiveTemplate[];
              if (!Array.isArray(list) || list.some((x) => typeof x.prefix !== 'string' || !Array.isArray(x.body))) throw new Error('Expected an array of { prefix, name, description, body[] }');
              const map = new Map(user.map((u) => [u.prefix, u]));
              for (const x of list) map.set(x.prefix, { prefix: x.prefix, name: String(x.name ?? x.prefix), description: String(x.description ?? ''), body: x.body.map(String) });
              save(Array.from(map.values()));
              notify({ kind: 'success', title: 'Live templates imported', message: `${list.length} template(s).` });
            } catch (err) { notify({ kind: 'error', title: 'Import failed', message: err instanceof Error ? err.message : String(err) }); }
          });
          input.click();
        }}>Import</Button>
      </div>
      <div className="st-split">
        <div className="st-list" role="listbox" aria-label="Live templates">
          {all.map((t) => (
            <div key={t.prefix} role="option" aria-selected={selected === t.prefix} className="st-list-item" data-selected={selected === t.prefix || undefined} onClick={() => pick(t)}>
              {t.prefix}{isUser(t.prefix) && <span className="st-badge" style={{ marginLeft: 6 }}>{defaults.has(t.prefix) ? 'modified' : 'user'}</span>}
            </div>
          ))}
        </div>
        {selected ? (
          <div className="st-body">
            <label className="st-title">Abbreviation</label><Input value={form.prefix} onChange={(e) => setForm({ ...form, prefix: e.target.value })} />
            <label className="st-title">Description</label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <label className="st-title">Template text (snippet syntax: ${'${1:name}'}, $0)</label>
            <textarea className="input st-area st-mono" rows={8} value={form.body.join('\n')} onChange={(e) => setForm({ ...form, body: e.target.value.split('\n') })} />
            <div className="st-toolbar">
              <Button variant="primary" disabled={!form.prefix.trim() || /\s/.test(form.prefix)} onClick={() => { save([...user.filter((u) => u.prefix !== form.prefix), { ...form, description: form.description || form.name }]); setSelected(form.prefix); }}>Save</Button>
              <Button disabled={!isUser(form.prefix)} onClick={() => { save(user.filter((u) => u.prefix !== form.prefix)); setSelected(null); }}>{defaults.has(form.prefix) ? 'Revert to built-in' : 'Delete'}</Button>
            </div>
            {/\s/.test(form.prefix) && <div className="st-error">The abbreviation cannot contain spaces.</div>}
          </div>
        ) : <div className="st-note">Select a live template to edit. Built-in templates can be overridden and reverted.</div>}
      </div>
    </div>
  );
}

const SAMPLE_CTX: RenderContext = { name: 'Example', namespace: 'MyCompany.MyApp', style: 'file-scoped', flags: {}, vars: { FILE: 'Example' }, usings: [], implicit: new Set(), indent: '    ', eol: '\n' };

export function FileTemplatesPage() {
  const [tplId, setTplId] = useState(TEMPLATES[0]?.id ?? '');
  const tpl = TEMPLATES.find((t) => t.id === tplId);
  const [fileIdx, setFileIdx] = useState(0);
  const file = tpl?.files[fileIdx];
  const key = file?.text.replace('{framework}', 'net8.0') ?? '';
  const [text, setText] = useState('');
  const [, bump] = useState(0);
  useEffect(() => { void platform().store.get<Record<string, string>>(TEMPLATE_OVERRIDES_KEY).then((o) => { if (o && typeof o === 'object') { setTemplateOverrides(o); bump((n) => n + 1); } }); }, []);
  useEffect(() => { setText(templateText(key) ?? ''); }, [key, tplId]);
  const vars = useMemo(() => {
    const set = new Set<string>();
    for (const t of TEMPLATES) for (const f of t.files) for (const m of (builtinTemplateText(f.text) ?? '').matchAll(/\$[A-Z_]+\$/g)) set.add(m[0]);
    return Array.from(set).sort();
  }, []);
  const preview = useMemo(() => { try { return renderText(text, SAMPLE_CTX).text; } catch (err) { return `Preview failed: ${err instanceof Error ? err.message : String(err)}`; } }, [text]);
  const persist = (o: Record<string, string>): void => { setTemplateOverrides(o); void platform().store.set(TEMPLATE_OVERRIDES_KEY, o); bump((n) => n + 1); };
  const overridden = key in getTemplateOverrides();
  return (
    <div>
      <div className="st-split">
        <div className="st-list" role="listbox" aria-label="File templates">
          {TEMPLATES.map((t) => <div key={t.id} role="option" aria-selected={t.id === tplId} className="st-list-item" data-selected={t.id === tplId || undefined} onClick={() => { setTplId(t.id); setFileIdx(0); }}>{t.title}</div>)}
        </div>
        {tpl && file ? (
          <div className="st-body">
            <div className="st-toolbar">
              {tpl.files.map((f, i) => <Button key={f.text} variant={i === fileIdx ? 'primary' : 'default'} onClick={() => setFileIdx(i)}>{f.name.replace('$FILE$', 'Name')}</Button>)}
            </div>
            <textarea className="input st-area st-mono" rows={9} aria-label="Template text" value={text} onChange={(e) => setText(e.target.value)} />
            <div className="st-toolbar">
              <Button variant="primary" onClick={() => persist({ ...getTemplateOverrides(), [key]: text })}>Save override</Button>
              <Button disabled={!overridden} onClick={() => { const o = { ...getTemplateOverrides() }; delete o[key]; persist(o); setText(builtinTemplateText(key) ?? ''); }}>Revert to default</Button>
              {overridden && <span className="st-badge">modified</span>}
            </div>
            <div className="st-note">Variables: {vars.join('  ') || '—'} · conditionals: <code>#if OPTION … #else … #endif</code></div>
            <div className="st-title">Preview</div>
            <pre className="st-pre">{preview}</pre>
          </div>
        ) : null}
      </div>
    </div>
  );
}
