// Protocol behaviour with a scripted transport: no Worker, fake timers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlslClient, IDLE_TERMINATE_MS, REQUEST_TIMEOUT_MS } from '../../editor/client';
import type { Transport } from '../../editor/client';
import type { FromServer, ToServer } from '../../editor/protocol';
import { applyChanges, DEFAULT_SERVER_SETTINGS, GlslServer } from '../../editor/server';

class Scripted implements Transport {
  sent: ToServer[] = [];
  terminated = false;
  emit: (m: FromServer) => void = () => {};
  crash: (reason: string) => void = () => {};
  post(m: ToServer): void {
    this.sent.push(m);
  }
  onMessage(l: (m: FromServer) => void): void {
    this.emit = l;
  }
  onCrash(l: (reason: string) => void): void {
    this.crash = l;
  }
  terminate(): void {
    this.terminated = true;
  }
  of<T extends ToServer['type']>(type: T): Extract<ToServer, { type: T }>[] {
    return this.sent.filter((m): m is Extract<ToServer, { type: T }> => m.type === type);
  }
}

let transports: Scripted[];
let client: GlslClient;
const events = { diagnostics: vi.fn(), resolveIncludes: vi.fn(async () => []), warn: vi.fn() };
const doc = { uri: 'u', path: '/a.frag', v: 1, content: 'abc', target: {}, version: () => doc.v, text: () => doc.content };

beforeEach(() => {
  vi.useFakeTimers();
  transports = [];
  events.diagnostics.mockClear();
  doc.v = 1;
  doc.content = 'abc';
  client = new GlslClient(() => {
    const t = new Scripted();
    transports.push(t);
    return t;
  }, events, DEFAULT_SERVER_SETTINGS);
});
afterEach(() => {
  client.dispose();
  vi.useRealTimers();
});

describe('GlslClient', () => {
  it('starts lazily and terminates after being idle', () => {
    expect(transports).toHaveLength(0);
    client.open(doc);
    client.close('u');
    vi.advanceTimersByTime(IDLE_TERMINATE_MS - 1);
    expect(transports[0].terminated).toBe(false);
    vi.advanceTimersByTime(1);
    expect(transports[0].terminated).toBe(true);
  });

  it('sends changes by descending offset so that replaying them in order is correct', () => {
    client.open(doc);
    client.change('u', [{ offset: 0, length: 1, text: 'XX' }, { offset: 2, length: 1, text: '' }]);
    const [change] = transports[0].of('change');
    expect(applyChanges('abc', change.changes)).toBe('XXb');
  });

  it('resolves stale, cancelled and timed-out requests with null', async () => {
    client.open(doc);
    const stale = client.request('hover', 'u');
    transports[0].emit({ v: 1, type: 'response', id: transports[0].of('request')[0].id, result: 'old', stale: true });
    await expect(stale).resolves.toBeNull();

    let cancel = (): void => {};
    const token = { isCancellationRequested: false, onCancellationRequested: (l: () => void) => ((cancel = l), { dispose() {} }) };
    const cancelled = client.request('hover', 'u', {}, token);
    cancel();
    await expect(cancelled).resolves.toBeNull();
    expect(transports[0].of('cancel')).toHaveLength(1);

    const slow = client.request('hover', 'u');
    vi.advanceTimersByTime(REQUEST_TIMEOUT_MS);
    await expect(slow).resolves.toBeNull();
  });

  it('drops diagnostics for an outdated version', () => {
    client.open(doc);
    doc.v = 2;
    transports[0].emit({ v: 1, type: 'diagnostics', uri: 'u', version: 1, markers: [], inactive: [], target: '' });
    expect(events.diagnostics).not.toHaveBeenCalled();
    transports[0].emit({ v: 1, type: 'diagnostics', uri: 'u', version: 2, markers: [], inactive: [], target: '' });
    expect(events.diagnostics).toHaveBeenCalledOnce();
  });

  it('restarts a crashed worker with backoff, replays documents and fails the request in flight', async () => {
    client.open(doc);
    const inFlight = client.request('hover', 'u');
    transports[0].crash('boom');
    await expect(inFlight).resolves.toBeNull();
    await expect(client.request('hover', 'u')).resolves.toBeNull();
    vi.advanceTimersByTime(500);
    expect(transports).toHaveLength(2);
    expect(transports[1].of('open')[0]).toMatchObject({ uri: 'u', text: 'abc' });
    transports[1].crash('again');
    vi.advanceTimersByTime(999);
    expect(transports).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(transports).toHaveLength(3);
  });

  it('leaves no timer or worker behind when disposed with a request in flight', async () => {
    client.open(doc);
    const inFlight = client.request('hover', 'u');
    client.dispose();
    await expect(inFlight).resolves.toBeNull();
    expect(transports[0].terminated).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('GlslServer robustness', () => {
  const run = (text: string, settings = {}) => {
    const out: FromServer[] = [];
    const server = new GlslServer({ post: (m) => out.push(m) });
    server.handle({ v: 1, type: 'config', settings: { ...DEFAULT_SERVER_SETTINGS, ...settings } });
    server.handle({ v: 1, type: 'open', uri: 'u', path: '/a.frag', version: 1, text, target: {} });
    return { server, out };
  };
  const published = (out: FromServer[]) => out.find((m) => m.type === 'diagnostics');

  it.each([
    ['binary content', '\u0000\u0001\u0002PNG\u0000'.repeat(50)],
    ['a byte-order mark and mixed line ends', '\uFEFF#version 460\r\nvoid main() {}\n\r'],
    ['no #version', 'void main() { gl_FragColor = vec4(1.0); }'],
    ['one very long line', `#version 460\nfloat a = ${'1.0 + '.repeat(3000)}1.0;\nvoid main() {}`],
    ['an empty file', ''],
  ])('survives %s', (_name, text) => {
    const { server, out } = run(text);
    vi.advanceTimersByTime(2000);
    expect(published(out)).toBeDefined();
    server.dispose();
  });

  it('degrades for files above the size limit but still formats them', () => {
    const { server, out } = run('#version 460\nvoid main(){\n}\n'.padEnd(3000, ' '), { maxFileSizeKB: 1 });
    vi.advanceTimersByTime(2000);
    expect(published(out)).toMatchObject({ target: 'large', markers: [] });
    server.handle({ v: 1, type: 'request', id: 1, method: 'hover', uri: 'u', version: 1, params: { position: { lineNumber: 2, column: 6 } } });
    server.handle({ v: 1, type: 'request', id: 2, method: 'format', uri: 'u', version: 1, params: {} });
    vi.advanceTimersByTime(10);
    expect(out.filter((m) => m.type === 'response').map((m) => m.type === 'response' && m.result !== null)).toEqual([false, true]);
    server.dispose();
  });

  it('drops a queued request that is cancelled and ignores closed documents', () => {
    const { server, out } = run('void main() {}');
    server.handle({ v: 1, type: 'request', id: 7, method: 'symbols', uri: 'u', version: 1, params: {} });
    server.handle({ v: 1, type: 'cancel', id: 7 });
    server.handle({ v: 1, type: 'close', uri: 'u' });
    vi.advanceTimersByTime(2000);
    expect(out).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
