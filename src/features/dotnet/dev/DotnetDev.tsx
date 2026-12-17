import { useEffect, useState } from 'react';
import { platform, platformReady } from '@/app/services';
import { FallbackDecoder, LineRing, LineSplitter } from '../taskRunner';
import { DotnetService, useDotnetInfo } from '../service';
import { ALL_TOOL_SETTING_DEFS } from '../toolSettings';
import { mergeProblems } from '@/features/problems/model';
import { runPureSelfTests, type CheckResult } from './selfTests';

async function runtimeChecks(): Promise<CheckResult[]> {
  const out: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail?: string): void => void out.push({ group: 'runtime', name, ok, detail: ok ? undefined : detail });
  const ring = new LineRing(20000);
  for (let i = 0; i < 25000; i++) ring.push(`l${i}`);
  check('LineRing is bounded (20 000) and counts drops', ring.length === 20000 && ring.dropped === 5000 && ring.at(0) === 'l5000' && ring.at(19999) === 'l24999', `${ring.length}/${ring.dropped}/${ring.at(0)}`);
  check('LineRing notice', ring.linesWithNotice()[0].includes('5000 earlier'));
  const dec = new FallbackDecoder();
  check('UTF-8 decode (Persian)', dec.decode(new TextEncoder().encode('سلام')) === 'سلام');
  check('invalid UTF-8 falls back to windows-1252', new FallbackDecoder().decode(new Uint8Array([0x63, 0x61, 0x66, 0xe9])) === 'café');
  const lines: string[] = [];
  const sp = new LineSplitter();
  sp.push('a\r\nb\rover', (l) => lines.push(l));
  sp.push('write\nc', (l) => lines.push(l));
  sp.flush((l) => lines.push(l));
  check('LineSplitter (CRLF, overwrite CR, chunk boundary)', JSON.stringify(lines) === JSON.stringify(['a', 'overwrite', 'c']), JSON.stringify(lines));
  const info = await DotnetService.info(true);
  check('DotnetService.info finds SDKs', info.available && info.sdks.length > 0, JSON.stringify(info.sdks));
  check('supportedTfms yields net11.0 with the simulated SDK 11', info.tfms.includes('net11.0'), info.tfms.join(','));
  const tpl = await DotnetService.templates();
  check('templates: built-in catalog present', tpl.some((t) => t.shortName === 'console') && tpl.some((t) => t.shortName === 'slnx'));
  const merged = mergeProblems(
    [{ uri: 'file:///C:/a/b.cs', path: 'C:/a/b.cs', items: [{ range: { start: { line: 4, character: 2 }, end: { line: 4, character: 6 } }, severity: 1, code: 'CS1002', message: '; expected' }] }],
    [{ id: 'd1', severity: 'error', code: 'CS1002', message: '; expected', file: 'C:/A/B.cs', line: 5, column: 3, tfms: [] }, { id: 'd2', severity: 'warning', code: 'CS0168', message: 'unused', file: 'C:/a/b.cs', line: 9, column: 1, tfms: [] }],
  );
  check('Problems merge de-duplicates (path, position, code) across LSP/build', merged.length === 2 && merged[0].source === 'lsp', JSON.stringify(merged.map((m) => m.id)));
  try {
    const p = await platform().pty.create({ shell: 'pwsh.exe', cols: 80, rows: 24, cwd: 'C:/Demo/SampleSolution' });
    let buf = '';
    p.onData((d) => (buf += d));
    await new Promise((r) => setTimeout(r, 30));
    p.write('echo héllo-ok\r');
    await new Promise((r) => setTimeout(r, 120));
    p.write('dotnet --version\r');
    await new Promise((r) => setTimeout(r, 120));
    p.kill();
    check('SimulatedShell: banner, prompt, echo, dotnet --version', buf.includes('Simulated shell') && buf.includes('héllo-ok') && buf.includes('11.0.100'), buf.slice(0, 200));
  } catch (err) {
    check('SimulatedShell', false, String(err));
  }
  return out;
}

export default function DotnetDev() {
  const [results, setResults] = useState<CheckResult[]>([]);
  const info = useDotnetInfo((s) => s.info);
  useEffect(() => {
    void platformReady.then(async () => setResults([...runPureSelfTests(), ...(await runtimeChecks())]));
  }, []);
  const failed = results.filter((r) => !r.ok);
  return (
    <div style={{ padding: 16, overflow: 'auto', height: '100vh', background: 'var(--bg-canvas)', color: 'var(--text)', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
      <h2 style={{ fontFamily: 'var(--font-ui)' }}>Agent 5 — dotnet / build / terminal self-checks</h2>
      <p>{results.length ? `${results.length - failed.length}/${results.length} passed` : 'running…'} · <a href="#/" style={{ color: 'var(--accent)' }}>back to IDE</a></p>
      <p>SDKs: {info.sdks.map((s) => s.version).join(', ') || '—'} · TFMs (derived): {info.tfms.join(', ') || '—'} · settings defined: {ALL_TOOL_SETTING_DEFS.length}</p>
      {results.map((r, i) => (
        <div key={i} style={{ color: r.ok ? 'var(--ok)' : 'var(--error)', whiteSpace: 'pre-wrap' }}>
          {r.ok ? '✔' : '✘'} [{r.group}] {r.name}
          {r.detail ? `\n    ${r.detail}` : ''}
        </div>
      ))}
    </div>
  );
}
