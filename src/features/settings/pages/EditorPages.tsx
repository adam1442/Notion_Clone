import { useEffect, useState } from 'react';
import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { Button } from '@/ui/Button';
import { EditorService } from '@/features/editor/service/EditorService';
import { getDoc, invalidateEditorConfig, refreshEditorConfig } from '@/features/editor/service/documents';
import { getMruList } from '@/features/editor/service/groupsStore';
import { useDraft } from '../draft';
import { useSettings } from '@/state/settings.store';
import { COLOR_SCHEME_KEY } from '@/features/editor/monaco/themes';
import { COLOR_OVERRIDES_STORE_KEY, saveThemeOverrides } from '@/features/editor/monaco/colorOverrides';

const SAMPLE = `public sealed class Invoice // فاکتور
{
    public string Title { get; init; } = "کتاب‌خانه"; // ZWNJ: می‌خواهم
    public decimal Total => Items.Sum(i => i.Price * i.Quantity); // != == => <= >=
}`;

export function FontPreviewPage() {
  const d = useDraft();
  const family = String(d.valueOf('editor.fontFamily'));
  const persian = String(d.valueOf('editor.persianFont'));
  const size = Number(d.valueOf('editor.fontSize'));
  const lh = Number(d.valueOf('editor.lineHeight'));
  return (
    <div>
      <div className="st-title">Preview</div>
      <pre className="st-preview" dir="auto" style={{ fontFamily: `${family}, ${persian}, monospace`, fontSize: size, lineHeight: lh > 0 ? `${lh}px` : 'normal', fontVariantLigatures: d.valueOf('editor.ligatures') === true ? 'normal' : 'none' }}>{SAMPLE}</pre>
      <div className="st-note">Shows the staged values live. Latin glyphs use the main font; Arabic-script characters fall back to the Persian font.</div>
    </div>
  );
}

const EC_DEFAULT = `root = true\n\n[*.cs]\nindent_style = space\nindent_size = 4\nend_of_line = crlf\ncharset = utf-8\ninsert_final_newline = true\ncsharp_style_namespace_declarations = file_scoped:suggestion\ncsharp_using_directive_placement = outside_namespace:suggestion\n`;

export function CodeStylePage() {
  const root = useWorkspace((s) => s.root);
  const [path] = useState(() => getMruList()[0]);
  const props = path ? getDoc(path)?.props : undefined;
  const ecPath = root ? `${root.replace(/\/$/, '')}/.editorconfig` : undefined;
  const [raw, setRaw] = useState<string | null>(null);
  useEffect(() => {
    if (!ecPath) return;
    void platform().fs.readBytes(ecPath).then((b) => setRaw(new TextDecoder().decode(b)), () => setRaw(null));
  }, [ecPath]);
  const save = async (text: string): Promise<void> => {
    if (!ecPath) return;
    await platform().fs.writeBytes(ecPath, new TextEncoder().encode(text));
    invalidateEditorConfig();
    await refreshEditorConfig();
    setRaw(text);
    notify({ kind: 'success', title: '.editorconfig saved', timeoutMs: 2500 });
  };
  return (
    <div>
      <div className="st-title">Resolved for {path ? path.split('/').pop() : 'the current file'}</div>
      <pre className="st-pre">{props ? JSON.stringify(props, null, 2) : 'Open a file in the editor to see the .editorconfig values that apply to it.'}</pre>
      <div className="st-toolbar">
        <Button disabled={!ecPath} onClick={() => { if (!ecPath) return; void (async () => { if (raw === null) await save(EC_DEFAULT); await EditorService.openFile(ecPath); })(); }}>{raw === null ? 'Create .editorconfig' : 'Open .editorconfig'}</Button>
        {!ecPath && <span className="st-note">Open a workspace first.</span>}
      </div>
      {ecPath && raw !== null && (
        <>
          <div className="st-title">Raw .editorconfig</div>
          <textarea className="input st-area st-mono" rows={10} aria-label=".editorconfig" value={raw} onChange={(e) => setRaw(e.target.value)} />
          <div className="st-toolbar"><Button variant="primary" onClick={() => void save(raw)}>Save .editorconfig</Button></div>
        </>
      )}
    </div>
  );
}

const TOKEN_VARS = ['--bg-editor', '--text', '--accent', '--selection', '--error', '--warn', '--ok'];

export function ColorSchemePage() {
  const [json, setJson] = useState('{}');
  const scheme = useSettings((s) => s.values[COLOR_SCHEME_KEY]) === 'darcula' ? 'darcula' : 'auto';
  useEffect(() => { void platform().store.get<Record<string, string>>(COLOR_OVERRIDES_STORE_KEY).then((o) => { if (o) setJson(JSON.stringify(o, null, 2)); }); }, []);
  const cs = getComputedStyle(document.documentElement);
  const apply = (): void => {
    let parsed: unknown;
    try { parsed = JSON.parse(json); } catch (e) { notify({ kind: 'error', title: 'Invalid JSON', message: e instanceof Error ? e.message : String(e) }); return; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { notify({ kind: 'error', title: 'Invalid overrides', message: 'Expected an object: { "keyword": "#CC7832" }' }); return; }
    void saveThemeOverrides(parsed as Record<string, unknown>).then((ignored) => notify({ kind: ignored.length ? 'warning' : 'info', title: 'Color overrides applied', message: ignored.length ? `Ignored: ${ignored.join(', ')}` : 'The editor colors were updated.' }));
  };
  return (
    <div>
      <div className="st-title">Editor color scheme</div>
      <div className="st-toolbar">
        <Button variant={scheme === 'auto' ? 'primary' : 'default'} onClick={() => useSettings.getState().setValue(COLOR_SCHEME_KEY, 'auto')}>Follow theme</Button>
        <Button variant={scheme === 'darcula' ? 'primary' : 'default'} onClick={() => useSettings.getState().setValue(COLOR_SCHEME_KEY, 'darcula')}>Darcula</Button>
      </div>
      <div className="st-title">Active theme colors</div>
      <div className="st-toolbar">
        {TOKEN_VARS.map((v) => <span key={v} className="st-inline"><span style={{ width: 16, height: 16, borderRadius: 4, border: '1px solid var(--border)', background: `var(${v})` }} /><span className="st-unit">{v.slice(2)} {cs.getPropertyValue(v).trim()}</span></span>)}
      </div>
      <div className="st-title">Token color overrides (JSON). Keys: keyword, string, number, comment, type, method, prop, … or Monaco color ids such as editor.background</div>
      <textarea className="input st-area st-mono" rows={6} aria-label="Token color overrides" value={json} onChange={(e) => setJson(e.target.value)} />
      <div className="st-toolbar">
        <Button variant="primary" onClick={apply}>Apply overrides</Button>
        <Button onClick={() => { setJson('{}'); void saveThemeOverrides({}); }}>Reset</Button>
      </div>
    </div>
  );
}
