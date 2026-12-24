import { loadMonaco } from '@/features/editor/monaco/loader';
import { useSettings } from '@/state/settings.store';
import { getInlaySettings, inlayGate } from '@/features/inlay/settings';
import { codeLensGate, getCodeLensSettings } from '@/features/codelens/settings';
import { LanguageServerManager } from '../LanguageServerManager';
import { FEATURES, configRequests, lastRequests, useFeatureTelemetry, type ConfigRecord, type FeatureId, type ProviderRecord, type RequestRecord } from '../featureTelemetry';
import { getLspSettings } from '../settings';

export interface MethodCap { method: string; static: boolean; dynamic: boolean }
export interface FeatureRow {
  id: FeatureId;
  label: string;
  caps: MethodCap[];
  advertised: boolean;
  provider?: ProviderRecord;
  editorOption: string;
  setting: string;
  last: readonly RequestRecord[];
}
export interface FeatureReport {
  server: { running: boolean; name: string; profile: string; version: string; ready: boolean };
  document: { path: string; languageId: string } | null;
  rows: FeatureRow[];
  configs: ConfigRecord[];
}

const j = (v: unknown): string => JSON.stringify(v);

export async function buildReport(): Promise<FeatureReport> {
  const client = LanguageServerManager.client;
  const monaco = await loadMonaco().catch(() => null);
  const ed = monaco?.editor.getEditors().find((e) => e.hasTextFocus()) ?? monaco?.editor.getEditors().find((e) => e.getModel()?.getLanguageId() === 'csharp') ?? monaco?.editor.getEditors()[0];
  const model = ed?.getModel() ?? null;
  const dyn = client?.dynamicRegistrations() ?? [];
  const inlay = getInlaySettings();
  const lens = getCodeLensSettings();
  const lsp = getLspSettings();
  const values = useSettings.getState().values;
  const providers = useFeatureTelemetry.getState().providers;
  const size = model?.getValueLength() ?? 0;
  const opt = (id: FeatureId): string => {
    if (!ed || !monaco) return 'no editor open';
    const O = monaco.editor.EditorOption;
    if (id === 'inlayHints') return j(ed.getOption(O.inlayHints));
    if (id === 'codeLens') return `codeLens=${j(ed.getOption(O.codeLens))} font=${j(ed.getOption(O.codeLensFontSize))}`;
    if (id === 'folding') return `folding=${j(ed.getOption(O.folding))}`;
    return '—';
  };
  const setting = (id: FeatureId): string => {
    switch (id) {
      case 'inlayHints': { const g = inlayGate(inlay, size); return `inlay.enabled=${inlay.enabled} mode=${inlay.displayMode} → ${g.on ? 'active' : `OFF (${g.reason ?? ''})`}`; }
      case 'codeLens': { const g = codeLensGate(lens, size); return `codelens.enabled=${lens.enabled} refs=${lens.references} impl=${lens.implementations} tests=${lens.tests} → ${g.on ? 'active' : `OFF (${g.reason ?? ''})`}`; }
      case 'semanticTokens': return `lsp.semanticHighlighting=${lsp.semanticHighlighting}`;
      case 'completion': return `unimported=${lsp.completionUnimportedTypes} snippets=${lsp.completionSnippets}`;
      case 'formatting': return `formatOnType=${lsp.formatOnType} organizeImports=${lsp.organizeImportsOnFormat}`;
      default: return `power save=${values['system.powerSave'] === true}`;
    }
  };
  const rows = FEATURES.map((f): FeatureRow => {
    const caps = f.methods.map((m): MethodCap => ({ method: m, static: !!client?.hasStatic(m), dynamic: dyn.some((r) => r.method === m) }));
    return { id: f.id, label: f.label, caps, advertised: !!client && f.methods.some((m) => client.supports(m)), provider: providers[f.id], editorOption: opt(f.id), setting: setting(f.id), last: lastRequests(f.id) };
  });
  return {
    server: { running: !!client, name: client?.serverInfo?.name ?? client?.profile.displayName ?? '—', profile: client?.profile.id ?? '—', version: client?.serverInfo?.version ?? 'n/a', ready: !!client?.isReady },
    document: model ? { path: model.uri.path, languageId: model.getLanguageId() } : null,
    rows,
    configs: configRequests(),
  };
}

export function reportToText(r: FeatureReport): string {
  const L: string[] = [];
  L.push(`Server: ${r.server.name} [${r.server.profile}] version ${r.server.version} — ${r.server.running ? (r.server.ready ? 'ready' : 'loading project') : 'not running'}`);
  L.push(`Document: ${r.document ? `${r.document.path} (${r.document.languageId})` : 'none'}`, '');
  for (const f of r.rows) {
    L.push(`## ${f.label}: server ${f.advertised ? 'ADVERTISES' : 'does NOT advertise'} ${f.caps[0].method}`);
    L.push(`  capabilities: ${f.caps.map((c) => `${c.method}${c.static ? ' [static]' : ''}${c.dynamic ? ' [dynamic]' : ''}`).join(', ')}`);
    L.push(`  provider: ${f.provider ? `${f.provider.registered ? 'registered' : 'NOT registered'} ${f.provider.languages.join(',')} ${f.provider.note ?? ''}` : 'unknown'}`);
    L.push(`  monaco option: ${f.editorOption}`, `  setting: ${f.setting}`);
    for (const q of f.last) L.push(`  ${new Date(q.t).toISOString().slice(11, 23)} ${q.method} ${q.params} ${q.ms} ms count=${q.count ?? '-'}${q.cancelled ? ' cancelled' : q.error ? ` ERROR ${q.error}` : ''}`);
    L.push('');
  }
  L.push('## workspace/configuration requests');
  for (const c of r.configs) L.push(`  ${c.known ? 'ok            ' : 'server default'} ${c.section} = ${j(c.value)}`);
  return L.join('\n');
}
