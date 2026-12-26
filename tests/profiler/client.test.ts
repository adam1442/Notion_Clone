import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfilerHostClient, type ClientDeps } from '@/features/profiler/host/client';
import { findHost } from '@/features/profiler/host/locate';
import { LineDecoder, type HostTransport } from '@/features/profiler/host/transport';
import { INITIAL_HOST_STATE, useProfilerHost } from '@/features/profiler/store/hostStore';

const golden = (name: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '../../tools/ProfilerHost.Tests/golden', name), 'utf8'));
const HELLO = golden('hello.response.json').result;

class Fake implements HostTransport {
  pid = 1;
  sent: any[] = [];
  killed = false;
  grace: number | undefined;
  autoHello = true;
  private msg: (l: string) => void = () => undefined;
  private exitCb: (c: number | null) => void = () => undefined;
  send(json: string): void {
    const m = JSON.parse(json);
    this.sent.push(m);
    if (m.type === 'hello' && this.autoHello) this.reply(m.id, HELLO);
    if (m.type === 'shutdown') this.reply(m.id, {});
  }
  reply(id: number, result: unknown): void { queueMicrotask(() => this.raw(JSON.stringify({ v: 1, id, ok: true, result, error: null }))); }
  raw(line: string): void { this.msg(line); }
  exit(code: number): void { this.exitCb(code); }
  onMessage(cb: (l: string) => void): void { this.msg = cb; }
  onStderr(): void { /* unused */ }
  onExit(cb: (c: number | null) => void): void { this.exitCb = cb; }
  async kill(graceMs?: number): Promise<void> { this.killed = true; this.grace = graceMs; }
  of(type: string): any[] { return this.sent.filter((m) => m.type === type); }
}

let fakes: Fake[] = [];
let now = 0;
function make(deps: Partial<ClientDeps> = {}): ProfilerHostClient {
  const c = new ProfilerHostClient({ isTrusted: () => true, isEnabled: () => true, idleMinutes: () => 3, now: () => now, ...deps });
  c.setTransportFactory(async () => { const f = new Fake(); fakes.push(f); return f; });
  return c;
}
const flush = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);
const last = (): Fake => fakes[fakes.length - 1]!;

beforeEach(() => { vi.useFakeTimers(); fakes = []; now = 0; useProfilerHost.setState({ ...INITIAL_HOST_STATE }, false); });
afterEach(() => vi.useRealTimers());

describe('ProfilerHostClient', () => {
  it('says hello once, even for concurrent callers', async () => {
    const c = make();
    const [a, b] = await Promise.all([c.ensureStarted(), c.ensureStarted()]);
    expect(a).toEqual(b);
    expect(fakes).toHaveLength(1);
    expect(useProfilerHost.getState().status).toBe('ready');
  });

  it('correlates responses that arrive out of order', async () => {
    const c = make();
    await c.ensureStarted();
    const list = c.request('listProcesses', undefined);
    const logs = c.request('host.log', { limit: 1 });
    await flush();
    const f = last();
    f.reply(f.of('host.log')[0].id, { lines: [], dropped: 7 });
    f.reply(f.of('listProcesses')[0].id, { processes: [], truncated: true });
    await expect(logs).resolves.toMatchObject({ dropped: 7 });
    await expect(list).resolves.toMatchObject({ truncated: true });
  });

  it('maps host errors to ProfilerError with the hint', async () => {
    const c = make();
    await c.ensureStarted();
    const p = c.request('listProcesses', undefined);
    await flush();
    last().raw(JSON.stringify({ ...golden('error.response.json'), id: last().of('listProcesses')[0].id }));
    await expect(p).rejects.toMatchObject({ code: 'E_NOT_IMPLEMENTED', hint: expect.stringContaining('not available') });
  });

  it('times out, sends cancel, and ignores the late answer', async () => {
    const c = make();
    await c.ensureStarted();
    const p = expect(c.request('listProcesses', undefined, { timeoutMs: 100 })).rejects.toMatchObject({ code: 'E_TIMEOUT' });
    await vi.advanceTimersByTimeAsync(101);
    await p;
    const f = last();
    const id = f.of('listProcesses')[0].id;
    expect(f.of('cancel')[0].params).toEqual({ targetId: id });
    f.reply(id, { processes: [], truncated: false });
    await flush();
  });

  it('cancels through an AbortSignal', async () => {
    const c = make();
    await c.ensureStarted();
    const abort = new AbortController();
    const p = expect(c.request('listProcesses', undefined, { signal: abort.signal })).rejects.toMatchObject({ code: 'E_CANCELLED' });
    await flush();
    abort.abort();
    await p;
    expect(last().of('cancel')).toHaveLength(1);
  });

  it('survives a malformed line and gives up after many', async () => {
    const c = make();
    await c.ensureStarted();
    last().raw('Unhandled exception: boom');
    expect(c.running).toBe(true);
    for (let i = 0; i < 9; i++) last().raw('{');
    expect(c.running).toBe(false);
    expect(useProfilerHost.getState().status).toBe('failed');
  });

  it('rejects pending requests on a crash, restarts on the next request, and stops a crash loop', async () => {
    const c = make();
    for (let i = 0; i < 3; i++) {
      await c.ensureStarted();
      const p = expect(c.request('listProcesses', undefined)).rejects.toMatchObject({ code: 'E_HOST_EXITED' });
      await flush();
      last().exit(134);
      await p;
    }
    expect(fakes).toHaveLength(3);
    await expect(c.ensureStarted()).rejects.toMatchObject({ code: 'E_HOST_EXITED' });
    expect(fakes).toHaveLength(3);
    await c.restart();
    expect(fakes).toHaveLength(4);
    expect(useProfilerHost.getState().status).toBe('ready');
  });

  it('keeps only the latest live sample while the UI is busy', async () => {
    const c = make();
    await c.ensureStarted();
    const seen: unknown[] = [];
    c.on('live.sample', (d) => seen.push(d));
    for (let i = 1; i <= 5; i++) last().raw(JSON.stringify({ v: 1, event: 'live.sample', data: { i } }));
    await flush();
    expect(seen).toEqual([{ i: 5 }]);
    expect(c.droppedSamples).toBe(4);
  });

  it('stops after the idle time only when hidden, idle and not held', async () => {
    const c = make();
    c.setVisible(true);
    await c.ensureStarted();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(c.running).toBe(true);
    const release = c.hold();
    c.setVisible(false);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(c.running).toBe(true);
    release();
    await vi.advanceTimersByTimeAsync(3 * 60_000 + 10);
    expect(c.running).toBe(false);
    expect(last().of('shutdown')).toHaveLength(1);
    expect(last().killed).toBe(true);
    expect(last().grace).toBeGreaterThan(0); // the host gets time to exit by itself (P-10)
    expect(useProfilerHost.getState().status).toBe('stopped');
  });

  it('does not spawn anything in Restricted Mode or when disabled', async () => {
    await expect(make({ isTrusted: () => false }).ensureStarted()).rejects.toMatchObject({ code: 'E_NOT_TRUSTED' });
    expect(useProfilerHost.getState().status).toBe('untrusted');
    await expect(make({ isEnabled: () => false }).ensureStarted()).rejects.toMatchObject({ code: 'E_DISABLED' });
    expect(fakes).toHaveLength(0);
  });

  it('kills a host that was still starting when stop() arrived', async () => {
    const c = make();
    let resolve!: (t: HostTransport) => void;
    c.setTransportFactory(() => new Promise((r) => { resolve = r; }));
    const p = expect(c.ensureStarted()).rejects.toMatchObject({ code: 'E_CANCELLED' });
    await c.stop('disabled');
    const f = new Fake();
    resolve(f);
    await p;
    expect(f.killed).toBe(true);
    expect(c.running).toBe(false);
  });
});

describe('ProfilerHostClient stop and trust', () => {
  it('stopping during the handshake is not reported as a failure', async () => {
    const c = make();
    c.setTransportFactory(async () => { const f = new Fake(); f.autoHello = false; fakes.push(f); return f; });
    const p = expect(c.ensureStarted()).rejects.toMatchObject({ code: 'E_CANCELLED' });
    await flush();
    await c.stop('test');
    await p;
    expect(last().killed).toBe(true);
    expect(useProfilerHost.getState().status).toBe('stopped');
  });

  it('stops a running host once the workspace is no longer trusted', async () => {
    let trusted = true;
    const c = make({ isTrusted: () => trusted });
    await c.ensureStarted();
    trusted = false;
    await expect(c.request('listProcesses', undefined)).rejects.toMatchObject({ code: 'E_NOT_TRUSTED' });
    expect(last().killed).toBe(true);
    expect(last().of('listProcesses')).toHaveLength(0);
    expect(useProfilerHost.getState().status).toBe('untrusted');
  });
});

describe('LineDecoder', () => {
  it('joins multi-byte characters split across chunks and enforces the limit', () => {
    const bytes = new TextEncoder().encode('{"a":"سارا"}\r\n{"b":1}\n');
    const d = new LineDecoder();
    const out: string[] = [];
    for (const b of bytes) out.push(...d.push(Uint8Array.of(b)));
    expect(out).toEqual(['{"a":"سارا"}', '{"b":1}']);
    expect(() => new LineDecoder(4).push(new TextEncoder().encode('123456'))).toThrow(/longer than/);
  });
});

describe('findHost', () => {
  const find = (settingPath: string, present: string[], dev = false) => findHost({ settingPath, exeDir: 'C:/repo/src-tauri/target/debug', dev, exists: async (p) => present.includes(p) });
  const bundled = 'C:/repo/src-tauri/target/debug/tools/profiler-host/ProfilerHost.exe';
  const built = 'C:/repo/tools/ProfilerHost/bin/Debug/net8.0/ProfilerHost.exe';

  it('prefers the setting, then the bundled host, then (dev only) the repository build', async () => {
    expect((await find('D:\\x\\ProfilerHost.dll', ['D:/x/ProfilerHost.dll', bundled]))).toMatchObject({ command: 'dotnet', args: ['D:/x/ProfilerHost.dll', 'serve'] });
    expect(await find('', [bundled, built], true)).toMatchObject({ command: bundled, args: ['serve'] });
    expect(await find('', [built], true)).toMatchObject({ path: built });
    expect(await find('', [built], false)).toBeNull();
  });
});
