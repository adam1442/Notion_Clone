import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { ProfilerHostClient } from '@/features/profiler/host/client';
import { startRecording } from '@/features/profiler/host/recording';
import type { HostTransport } from '@/features/profiler/host/transport';
import { INITIAL_HOST_STATE, useProfilerHost } from '@/features/profiler/store/hostStore';

const golden = (name: string): any => JSON.parse(fs.readFileSync(path.join(__dirname, '../../tools/ProfilerHost.Tests/golden', name), 'utf8'));
const START = golden('session.start.request.json').params;
const STARTED = golden('session.start.response.json').result;
const STOPPED = golden('session.stop.response.json').result;
const state = golden('session.state.event.json');

/** A host that answers from the golden files and announces states the way the real one does (before the response). */
class FakeHost implements HostTransport {
  pid = 1;
  sent: any[] = [];
  failStart = false;
  private msg: (l: string) => void = () => undefined;
  private exitCb: (c: number | null) => void = () => undefined;
  private line(o: object): void { this.msg(JSON.stringify(o)); }
  announce(s: string): void { this.line({ ...state, data: { ...state.data, state: s } }); }
  send(json: string): void {
    const m = JSON.parse(json);
    this.sent.push(m);
    const ok = (result: unknown): void => this.line({ v: 1, id: m.id, ok: true, result, error: null });
    queueMicrotask(() => {
      if (m.type === 'hello') ok(golden('hello.response.json').result);
      if (m.type === 'shutdown') ok({});
      if (m.type === 'session.start') {
        this.announce('starting');
        if (this.failStart) this.line({ v: 1, id: m.id, ok: false, result: null, error: { code: 'E_BUSY', message: 'busy', hint: '' } });
        else { this.announce('recording'); ok(STARTED); }
      }
      if (m.type === 'session.stop') { this.announce('stopping'); this.announce('saved'); ok(STOPPED); }
    });
  }
  exit(code: number): void { this.exitCb(code); }
  onMessage(cb: (l: string) => void): void { this.msg = cb; }
  onStderr(): void { /* unused */ }
  onExit(cb: (c: number | null) => void): void { this.exitCb = cb; }
  async kill(): Promise<void> { /* nothing to kill */ }
}

let host: FakeHost;
function make(): ProfilerHostClient {
  const client = new ProfilerHostClient({ isTrusted: () => true, isEnabled: () => true, idleMinutes: () => 3, now: () => 0 });
  host = new FakeHost();
  client.setTransportFactory(async () => host);
  return client;
}

beforeEach(() => useProfilerHost.setState({ ...INITIAL_HOST_STATE }, false));

describe('startRecording', () => {
  it('starts, reports every state and stops with the saved session', async () => {
    const client = make();
    const states: string[] = [];
    const recording = await startRecording(client, START, (s) => states.push(s.state));
    expect(recording.sessionId).toBe(STARTED.sessionId);
    const session = await recording.stop();
    expect(session.state).toBe('saved');
    expect((await recording.finished).state).toBe('saved');
    expect(states).toEqual(['starting', 'recording', 'stopping', 'saved']);
    expect(host.sent.map((m) => m.type)).toEqual(['hello', 'session.start', 'session.stop']);
    await client.stop('test');
  });

  it('passes the host error on when the start is refused', async () => {
    const client = make();
    await client.ensureStarted();
    host.failStart = true;
    await expect(startRecording(client, START)).rejects.toMatchObject({ code: 'E_BUSY' });
    await client.stop('test');
  });

  it('rejects `finished` when the host dies while recording', async () => {
    const client = make();
    const recording = await startRecording(client, START);
    host.exit(1);
    await expect(recording.finished).rejects.toMatchObject({ code: 'E_HOST_EXITED' });
  });
});
