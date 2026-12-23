import type { DiagnosticsResult } from './protocol';

export interface ReportContext {
  demo: boolean;
  hostPath?: string;
  hostState: string;
  hostMessage?: string;
  targetMajor?: number;
  hostMajor?: number;
  runtimes?: string[] | null;
  editorTime?: string;
}

/** Plain-text, copyable Preview Diagnostics report (editor side + host side). Pure: unit-tested headless. */
export function formatDiagnosticsReport(res: DiagnosticsResult | null, ctx: ReportContext): string {
  const L: string[] = [];
  L.push('Kekenik Code — XAML Preview Diagnostics', ctx.editorTime ? `Generated: ${ctx.editorTime}` : '', '');
  if (ctx.demo) {
    L.push('!! DEMO RENDERER — this is the browser canvas renderer, it cannot see system fonts and is not WPF. Run the desktop app with XamlPreviewHost.exe for real results.', '');
  }
  L.push('[Editor]');
  L.push(`  host path: ${ctx.hostPath ?? '(not found)'}`);
  L.push(`  host state: ${ctx.hostState}${ctx.hostMessage ? ` — ${ctx.hostMessage.split('\n')[0]}` : ''}`);
  L.push(`  project targets: ${ctx.targetMajor ? `net${ctx.targetMajor}.0-windows (WPF ${ctx.targetMajor})` : '(unknown)'}`);
  L.push(`  host runs WPF: ${ctx.hostMajor ?? '(unknown)'}${ctx.targetMajor && ctx.hostMajor && ctx.hostMajor < ctx.targetMajor ? '   <-- OLDER than the project' : ''}`);
  L.push(`  installed Desktop Runtimes: ${ctx.runtimes === undefined ? '(not checked)' : ctx.runtimes === null ? '(dotnet --list-runtimes failed)' : ctx.runtimes.join(', ') || '(none)'}`);
  if (!res) {
    L.push('', '[Host]', '  No answer: the host is not running, is too old (protocol 1: no diagnostics) or timed out. Run  XamlPreviewHost.exe --diagnostics  from a terminal for the same report.');
    return L.join('\n');
  }
  let sec = '';
  for (const i of res.diagnostics) {
    if (i.section !== sec) {
      sec = i.section;
      L.push('', `[${sec}]`);
    }
    L.push(`  ${i.status === 'ok' ? 'ok   ' : i.status === 'warn' ? 'WARN ' : i.status === 'fail' ? 'FAIL ' : '     '}${i.key}: ${i.value}`);
  }
  if (res.probes.length) {
    L.push('', '[Render probe — same text measured through XamlReader.Parse(<TextBlock FontFamily="…">)]');
    for (const p of res.probes) L.push(`  ${p.font.padEnd(28)} width ${p.width.toFixed(1).padStart(7)}  fallback ${p.baselineWidth.toFixed(1).padStart(7)}  ${p.applied ? 'APPLIED' : 'same as fallback'}${p.note ? ` — ${p.note}` : ''}`);
  }
  if (res.elapsedMs !== undefined) L.push('', `Host time: ${res.elapsedMs} ms`);
  return L.join('\n');
}

/** One-line verdict for a font probe, used by the dialog header. */
export function probeVerdict(res: DiagnosticsResult | null, font: string): 'applied' | 'fallback' | 'failed' | 'unknown' {
  const p = res?.probes.find((x) => x.font.toLowerCase() === font.toLowerCase());
  if (!p) return 'unknown';
  if (p.note?.startsWith('FAILED')) return 'failed';
  return p.applied ? 'applied' : 'fallback';
}
