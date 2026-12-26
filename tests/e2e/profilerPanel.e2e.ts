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
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { CpuQueries } from '../../src/features/profiler/host/cpuQueries';
import type { Session } from '../../src/features/profiler/host/protocol';
import { buildOverlay, heatBucket, locateMethodLine } from '../../src/features/profiler/ide/overlayModel';
import { fileKey } from '../../src/features/profiler/ide/pathKey';
import { SourceResolver, listSourceFiles } from '../../src/features/profiler/ide/sourceMap';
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
let recorded: Session | null = null;

afterAll(async () => { app?.kill(); await client.stop('test-end'); rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); });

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
    recorded = session;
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
  it('IDE integration: the hot methods of the real session resolve to the fixture source file and line (Source Resolution Service + overlay model)', async () => {
    expect(recorded, 'the recording test must have run first').not.toBeNull();
    const session = recorded!;
    const root = path.resolve(process.cwd(), 'tools/ProfilerFixtures/CpuRatio').replace(/\\/g, '/');
    const walk = (dir: string): { name: string; path: string; kind: string }[] =>
      readdirSync(dir, { withFileTypes: true }).map((e) => ({ name: e.name, path: `${dir}/${e.name}`, kind: e.isDirectory() ? 'dir' : 'file' }));
    const resolver = new SourceResolver({
      listFiles: () => listSourceFiles(root, async (d) => walk(d)),
      exists: async (p) => existsSync(p),
      readText: async (p) => readFileSync(p, 'utf8'),
    });
    const q = new CpuQueries(client, { sessionId: session.sessionId, sessionsDir: tmp.replace(/\\/g, '/'), workspaceKey: 'e2e' }, { userModules: ['CpuRatio'], outputDirs: null });
    const hot = await q.hotSpots({ limit: 50, myCodeOnly: true });
    const hotA = hot.rows.find((r) => /HotA$/.test(r.method.name));
    expect(hotA, `rows: ${hot.rows.map((r) => r.method.name).join(', ')}`).toBeTruthy();

    // 1) by file/line when the host knows the PDB path (any path style / drive), 2) by type + member when it does not.
    const byType = await resolver.resolve({ type: hotA!.method.typeName, member: hotA!.method.name });
    expect(byType, 'type/member resolution').not.toBeNull();
    expect(byType!.path.endsWith('/Program.cs')).toBe(true);
    const text = readFileSync(byType!.path, 'utf8').split('\n');
    expect(text[(byType!.line ?? 1) - 1]).toContain('HotA(');
    if (hotA!.method.file) {
      const byFile = await resolver.resolve({ file: hotA!.method.file, line: hotA!.method.line });
      expect(byFile, `host path ${hotA!.method.file}`).not.toBeNull();
      expect(fileKey(byFile!.path)).toBe(fileKey(byType!.path));
    }

    // The overlay model puts HotA in that file with the hottest heat step, and the method is found again in the real text.
    const resolved = new Map<string, string | null>();
    if (hotA!.method.file) resolved.set(fileKey(hotA!.method.file), byType!.path);
    const rows = hotA!.method.file ? hot.rows : hot.rows.map((r) => ({ ...r, method: { ...r.method, file: byType!.path, line: byType!.line } }));
    if (!hotA!.method.file) resolved.set(fileKey(byType!.path), byType!.path);
    const overlay = buildOverlay({ sessionId: session.sessionId, title: session.title, recordedEndMs: Date.now() + 60_000, lostEvents: session.lostEvents, rows, findings: [], resolved });
    const file = overlay.files[fileKey(byType!.path)];
    expect(file, 'overlay file').toBeTruthy();
    const mA = file.methods.find((x) => /HotA$/.test(x.name))!;
    expect(mA.percent).toBeGreaterThan(40); // known answer: ~75 % of the CPU (tolerance 5 points in the fixture; sampling noise allowed here)
    expect(heatBucket(mA.percent)).toBe(4);
    expect(locateMethodLine((n) => text[n - 1] ?? '', text.length, mA)).toBe(byType!.line);
    expect(file.stale).toBe(false);
  }, 60_000);
});
