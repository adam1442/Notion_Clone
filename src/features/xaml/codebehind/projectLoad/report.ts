import { LanguageServerManager } from '@/features/lsp/LanguageServerManager';
import { lspLogStore } from '@/features/lsp/stores/logStore';
import { getRawDiagnostics, useDiagnostics } from '@/features/lsp/stores/diagnosticsStore';
import { getServerStatus } from '@/features/lsp/stores/statusStore';
import { codeOf } from '../filter';
import { inspectGenerated, type GeneratedInspection } from '../generated/inspect';
import { isWpfModel, resolveProject } from '../generated/service';
import { formatIssue } from '../generated/msbuildDiag';
import { genStatus, useGenStatus, type GenSummary } from '../generated/status';
import { getCodeBehindSettings, type CodeBehindSettings } from '../settings';

export interface ProjectLoadReport {
  at: number;
  server: { id: string; name: string; state: string; pid?: number; startedAt?: number; demo: boolean; error?: string; ready: boolean };
  project: null | { path: string; name: string; useWpf: boolean; sdk: string; tfms: string[]; xamlWithClass: string[]; indexed: boolean };
  generated: GeneratedInspection | null;
  evidence: { logLines: string[]; initComplete: boolean; needsRestore: boolean; counts: { CS0103: number; CS1061: number; CS0117: number; files: number } };
  last?: GenSummary;
  output: string[];
  settings: CodeBehindSettings;
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function evidence(name: string | undefined): ProjectLoadReport['evidence'] {
  const re = name ? new RegExp(esc(name), 'i') : null;
  const interesting = /projectInitializationComplete|needs? restore|NeedsRestore|restore|project(s)? (loaded|load)|failed to load|workspace\/_roslyn/i;
  const all = lspLogStore.lines().slice(-600);
  const lines = all.filter((l) => (re && re.test(l.text)) || interesting.test(l.text)).slice(-25).map((l) => `[${new Date(l.t).toISOString().slice(11, 19)}] ${l.text}`);
  const counts = { CS0103: 0, CS1061: 0, CS0117: 0, files: 0 };
  for (const f of Object.values(useDiagnostics.getState().files)) {
    if (!/\.xaml\.cs$/i.test(f.path)) continue;
    let hit = false;
    for (const d of getRawDiagnostics(f.path)) {
      const c = codeOf(d);
      if (c === 'CS0103' || c === 'CS1061' || c === 'CS0117') {
        counts[c]++;
        hit = true;
      }
    }
    if (hit) counts.files++;
  }
  return { logLines: lines, initComplete: all.some((l) => /projectInitializationComplete/i.test(l.text)) || !!LanguageServerManager.client?.isReady, needsRestore: all.some((l) => /needs? restore|NeedsRestore/i.test(l.text)), counts };
}

/** Gathers everything the Project Load view shows (and what “Copy report” exports). Never throws. */
export async function buildReport(path?: string): Promise<ProjectLoadReport> {
  const st = getServerStatus();
  const server = {
    id: LanguageServerManager.profile?.id ?? st.serverId ?? 'none', name: st.serverName ?? LanguageServerManager.profile?.displayName ?? 'not started', state: st.state, pid: st.pid, startedAt: st.startedAt,
    demo: st.demo, error: st.error, ready: !!LanguageServerManager.client?.isReady,
  };
  let project: ProjectLoadReport['project'] = null;
  let generated: GeneratedInspection | null = null;
  let key = '';
  let name: string | undefined;
  try {
    const c = await resolveProject(path);
    if (c) {
      key = c.key;
      name = c.model?.name ?? c.p.info.assembly;
      generated = await inspectGenerated(c.rt, c.p);
      genStatus.inspection(c.key, generated.namesOk && generated.xamls.length > 0);
      project = {
        path: c.p.info.path, name: name ?? c.p.info.assembly, useWpf: isWpfModel(c.model), sdk: c.model?.sdk ?? '(not detected)', tfms: c.model?.targetFrameworks ?? [],
        xamlWithClass: generated.xamls.map((x) => x.xaml), indexed: c.p.ready,
      };
    }
  } catch (err) {
    genStatus.output([...useGenStatus.getState().output, `report: ${String(err)}`]);
  }
  return { at: Date.now(), server, project, generated, evidence: evidence(name), last: key ? useGenStatus.getState().last[key] : undefined, output: useGenStatus.getState().output, settings: getCodeBehindSettings() };
}

const ago = (t: number): string => (t ? `${Math.max(0, Math.round((Date.now() - t) / 1000))} s ago` : '—');
const iso = (t: number): string => (t ? new Date(t).toISOString().replace('T', ' ').slice(0, 19) : '—');

export function formatReport(r: ProjectLoadReport): string {
  const L: string[] = [];
  L.push(`Project Load report — ${iso(r.at)}`, '', '== Language server');
  L.push(`  server:   ${r.server.name} (${r.server.id})${r.server.demo ? ' [demo]' : ''}`, `  state:    ${r.server.state}${r.server.ready ? ' (project initialization complete)' : ''}`, `  pid:      ${r.server.pid ?? '—'}`, `  started:  ${r.server.startedAt ? `${iso(r.server.startedAt)} (${ago(r.server.startedAt)})` : '—'}`);
  if (r.server.error) L.push(`  error:    ${r.server.error}`);
  L.push('', '== Project');
  if (!r.project) L.push('  no WPF project found (open a .xaml or code-behind file first)');
  else {
    L.push(`  path:     ${r.project.path}`, `  UseWPF:   ${r.project.useWpf ? 'yes' : 'NO — not detected'}`, `  SDK:      ${r.project.sdk}`, `  TFM(s):   ${r.project.tfms.join(', ') || '—'}`, `  XAML with x:Class: ${r.project.xamlWithClass.length}${r.project.indexed ? '' : ' (index still loading)'}`);
  }
  const g = r.generated;
  L.push('', '== Restore');
  if (!g) L.push('  —');
  else L.push(`  obj/project.assets.json: ${g.assets.state === 'missing' ? 'MISSING — run Restore (everything is unresolved without it)' : g.assets.state === 'stale' ? 'older than the .csproj — restore needed' : `ok (${iso(g.assets.mtimeMs)})`}`);
  L.push('', '== Generated files (obj/**/*.g.cs, *.g.i.cs)');
  if (!g) L.push('  —');
  else {
    L.push(`  ${g.files.length} file(s) found`);
    for (const x of g.xamls) {
      const f = x.gen ? `${x.gen.kind} ${iso(x.gen.mtimeMs)}` : 'no generated file';
      const extra = x.state === 'missing-names' ? ` — missing fields: ${x.missingNames.join(', ')}` : '';
      L.push(`  [${x.state.toUpperCase().padEnd(13)}] ${x.xaml.split(/[\\/]/).slice(-2).join('/')}  (xaml ${iso(x.xamlMtime)}; ${f})${extra}`);
    }
    if (g.xamls.length === 0) L.push('  no XAML files with x:Class indexed');
  }
  const e = r.evidence;
  L.push('', '== Language server evidence', `  projectInitializationComplete: ${e.initComplete ? 'yes' : 'not seen'}`, `  "needs restore" reported:     ${e.needsRestore ? 'YES' : 'no'}`, `  unresolved-name diagnostics in code-behind (raw): CS0103=${e.counts.CS0103} CS1061=${e.counts.CS1061} CS0117=${e.counts.CS0117} in ${e.counts.files} file(s)`);
  for (const l of e.logLines) L.push(`  | ${l}`);
  L.push('', '== Last generation');
  if (!r.last) L.push('  none in this session');
  else L.push(`  ${iso(r.last.at)} reason=${r.last.reason} ok=${r.last.ok} strategy=${r.last.strategy ?? '—'} verified=${r.last.verified} serverPickedUp=${r.last.serverPickedUp ?? 'n/a'} (${Math.round(r.last.durationMs / 100) / 10} s)`, `  ${r.last.message}`, ...r.last.escalation.map((x) => `  - ${x}`));
  if (r.last?.issues?.length) {
    L.push('', '== Markup compiler / MSBuild problems (root cause)');
    for (const i of r.last.issues.slice(0, 12)) L.push(`  ${i.severity.toUpperCase().padEnd(7)} ${formatIssue(i)}`);
    if (r.last.blockedByXaml) L.push('  → Generation is blocked by the XAML above (not by the IDE or the language server). Fix it and save; the IDE retries automatically.');
  }
  if (r.output.length) L.push('', '== Last command output (tail)', ...r.output.slice(-40).map((x) => `  ${x}`));
  L.push('', '== Settings', `  autoSync=${r.settings.autoSync} timeout=${r.settings.timeoutSeconds}s restartIfNeeded=${r.settings.restartServerIfNeeded} fallback=${r.settings.fallback} suppress=${r.settings.suppress}`);
  return L.join('\n');
}
