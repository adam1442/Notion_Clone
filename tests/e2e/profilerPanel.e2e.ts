/**
 * The panel's whole data path against the REAL profiler host and a REAL fixture app (CpuRatio):
 *   Recorder (attach to the running app) → record 5 s → session saved → analyzed → Overview data present.
 * The orchestration, the host protocol and the Overview model are the real ones; only the IDE services (build, Run window,
 * paths) are replaced. Rendering of the panel is covered by tests/profiler/panel.test.ts with a fake host.
 *
 * Needs: KK_PROFILER_HOST=<ProfilerHost.exe or .dll>, KK_FIXTURE_CPURATIO=<CpuRatio.dll> (see .github/workflows/ci-check.yml).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { ProfilerHostClient } from '../../src/features/profiler/host/client';
import { buildOverview, loadOverviewData } from '../../src/features/profiler/model/overview';
import { DEFAULT_OPTIONS, presetById } from '../../src/features/profiler/model/presets';
import { Recorder } from '../../src/features/profiler/session/recorder';
import { LineDecoder, type HostTransport } from '../../src/features/profiler/host/transport';
import { useRecording } from '../../src/features/profiler/store/recordingStore';

vi.mock('@/app/services', () => ({ platform: () => ({ system: { info: async () => ({ appDataDir: os.tmpdir() }) }, fs: { stat: async () => null }, process: {} }) }));

const hostPath = process.env.KK_PROFILER_HOST ?? '';
const fixtureDll = process.env.KK_FIXTURE_CPURATIO ?? '';
const enabled = existsSync(hostPath) && existsSync(fixtureDll);

function nodeTransport(): HostTransport {
  const isDll = /\.dll$/i.test(hostPath);
  const child = spawn(isDll ? 'dotnet' : hostPath, isDll ? [hostPath, 'serve'] : ['serve'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const decoder = new LineDecoder();
  let onLine: (l: string) => void = () => undefined;
  child.stdout.on('data', (b: Buffer) => { for (const l of decoder.push(new Uint8Array(b))) onLine(l); });
  return {
    pid: child.pid,
    send: (json) => void child.stdin.write(`${json}\n`),
    onMessage: (cb) => { onLine = cb; },
    onStderr: (cb) => void child.stderr.on('data', (b: Buffer) => cb(b.toString('utf8'))),
    onExit: (cb) => void child.on('exit', (code) => cb(code)),
    kill: async () => { child.kill(); },
  };
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'kk-prof-e2e-'));
const client = new ProfilerHostClient({ isTrusted: () => true, isEnabled: () => true, idleMinutes: () => 3 });
client.setTransportFactory(async () => nodeTransport());
let app: ChildProcess | null = null;

afterAll(async () => { app?.kill(); await client.stop('test-end'); rmSync(tmp, { recursive: true, force: true }); });

describe.skipIf(!enabled)('profiler panel data path against the real host', () => {
  it('records the CpuRatio fixture for 5 s, saves the session and produces Overview data', async () => {
    const dll = fixtureDll.replace(/\\/g, '/');
    const ready = vi.fn();
    const rec = new Recorder({
      client,
      paths: async () => ({ sessionsDir: tmp.replace(/\\/g, '/'), workspaceKey: 'e2e' }),
      now: () => Date.now(),
      onReady: ready,
      resolveProject: async (t, configuration) => ({ name: t.name, configuration, framework: 'net8.0', dll, cwd: path.dirname(dll).replace(/\\/g, '/'), outputDirs: [path.dirname(dll).replace(/\\/g, '/')], userModules: ['CpuRatio'] }),
      build: async () => true,
      exists: async (p) => existsSync(p),
      launchInRunWindow: async () => {
        app = spawn('dotnet', [dll, '--seconds', '25'], { stdio: 'ignore' });
        return app.pid!;
      },
    });

    await rec.start({ target: { kind: 'project', projectPath: 'C:/x/CpuRatio.csproj', name: 'CpuRatio' }, preset: presetById('cpu'), options: { ...DEFAULT_OPTIONS, durationSeconds: 5, includeFreezes: false }, configuration: 'Release' });
    expect(useRecording.getState().m.state, JSON.stringify(useRecording.getState().m.failure)).toBe('recording');

    for (let i = 0; i < 240 && useRecording.getState().m.state !== 'ready' && useRecording.getState().m.state !== 'failed'; i++) await new Promise((r) => setTimeout(r, 250));
    const m = useRecording.getState().m;
    expect(m.state, JSON.stringify(m.failure)).toBe('ready');
    expect(ready).toHaveBeenCalledOnce();
    const session = m.session!;
    expect(session.durationMs).toBeGreaterThan(3000);
    expect(session.sampleCount ?? 0).toBeGreaterThan(0);
    expect(session.fileBytes).toBeGreaterThan(0);

    const data = await loadOverviewData(client, session, { sessionId: session.sessionId, sessionsDir: tmp.replace(/\\/g, '/'), workspaceKey: 'e2e' }, { userModules: ['CpuRatio'], outputDirs: null });
    const model = buildOverview(data);
    expect(model.cards).toHaveLength(6);
    expect(data.failed, `failed parts: ${data.failed.join(',')}`).toEqual([]);
    expect(data.hot?.[0]?.method.name).toMatch(/Hot[AB]/);
    expect(model.quality.kind).not.toBe('unknown');
  }, 110_000);
});
