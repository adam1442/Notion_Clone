/**
 * Node self-check of the XAML preview client logic (agent 25B): framing, element/source maps, latest-wins queue, restart hint, crash restart,
 * handshake failures. Run: node scripts/run-ts-check.mjs scripts/xaml-preview-checks.ts
 * Not covered (needs Windows + the real host): process spawn, runtime-missing wording of the real apphost, rendering.
 */
import { encodeFrame, FrameDecoder, FrameError } from '../src/features/xaml/preview/frames';
import { buildIndex, uidAtPoint, uidAtPosition } from '../src/features/xaml/preview/store';
import { previewHost } from '../src/features/xaml/preview/hostClient';
import { usePreviewHost } from '../src/features/xaml/preview/hostStore';
import type { HostTransport } from '../src/features/xaml/preview/transport';
import { useTrust } from '../src/features/trust/trustCore';

// headless run: the client refuses to start in Restricted Mode — mark the (fake) workspace trusted
useTrust.setState({ trusted: true, reason: 'trusted-path' });

let fail = 0;
const eq = (name: string, a: unknown, b: unknown): void => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` got ${JSON.stringify(a)} want ${JSON.stringify(b)}`}`);
};
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// ── framing ────────────────────────────────────────────────────────────────
const fa = encodeFrame('{"a":"سلام"}');
const fb = encodeFrame('{"b":2}');
const dec = new FrameDecoder();
const all = new Uint8Array(fa.length + fb.length);
all.set(fa, 0);
all.set(fb, fa.length);
let got: string[] = [];
for (let i = 0; i < all.length; i += 7) got = got.concat(dec.push(all.subarray(i, i + 7)));
eq('frames: byte-wise delivery, UTF-8 Persian, two frames', got, ['{"a":"سلام"}', '{"b":2}']);
eq('frames: both in one chunk', new FrameDecoder().push(all), ['{"a":"سلام"}', '{"b":2}']);
let threw = false;
try { new FrameDecoder().push(new TextEncoder().encode('Content-Length: 99999999999\r\n\r\n')); } catch (e) { threw = e instanceof FrameError; }
eq('frames: oversize frame rejected', threw, true);
threw = false;
try { new FrameDecoder().push(new TextEncoder().encode(`${'x'.repeat(9000)}`)); } catch (e) { threw = e instanceof FrameError; }
eq('frames: oversize header rejected', threw, true);
const big = JSON.stringify({ p: 'A'.repeat(3_000_000) });
const bd = new FrameDecoder();
const bf = encodeFrame(big);
let bigOut: string[] = [];
for (let i = 0; i < bf.length; i += 65536) bigOut = bigOut.concat(bd.push(bf.subarray(i, i + 65536)));
eq('frames: 3 MB body in 64 KB chunks', bigOut.length === 1 && bigOut[0].length === big.length, true);

// ── maps ───────────────────────────────────────────────────────────────────
const ix = buildIndex(
  [{ uid: 'a', type: 'Grid', x: 0, y: 0, w: 200, h: 100 }, { uid: 'b', type: 'Button', name: 'ok', x: 10, y: 10, w: 50, h: 20, parentUid: 'a' }],
  [{ uid: 'a', startLine: 1, startCol: 1, endLine: 5, endCol: 8, tagEndLine: 1, tagEndCol: 20 }, { uid: 'b', startLine: 3, startCol: 5, endLine: 3, endCol: 40 }],
);
eq('map: caret inside the button → b', uidAtPosition(ix, 3, 10), 'b');
eq('map: caret on the grid line → a', uidAtPosition(ix, 2, 3), 'a');
eq('map: end is exclusive', uidAtPosition(ix, 3, 40), 'a');
eq('map: outside → null', uidAtPosition(ix, 9, 1), null);
eq('point: inside button', uidAtPoint(ix.byUid.size ? [...ix.byUid.values()] : [], 20, 15).uid, 'b');
eq('point: chain innermost first', uidAtPoint([...ix.byUid.values()], 20, 15).chain, ['b', 'a']);

// ── client with a fake host ───────────────────────────────────────────────
interface Fake extends HostTransport { sent: { type: string; id: number }[]; crash(code: number): void; reply: (m: { type: string; id: number }) => object | null }
function makeFake(opts: { delay?: number; restartOnRender?: boolean; failHello?: boolean; protocol?: number } = {}): Fake {
  let msg: (j: string) => void = () => undefined;
  let exit: (c: number | null) => void = () => undefined;
  let err: (s: string) => void = () => undefined;
  const t: Fake = {
    demo: false, pid: 4242, sent: [],
    send(json) {
      const m = JSON.parse(json) as { type: string; id: number };
      t.sent.push(m);
      if (m.type === 'hello' && opts.failHello) { err('You must install .NET Desktop Runtime to run this application.'); setTimeout(() => exit(-2147450749), 5); return; }
      const out = m.type === 'hello' ? { type: 'hello', id: m.id, ok: true, version: '1.0', runtime: '.NET 8', wpfVersion: '8', protocol: opts.protocol ?? 1, pid: 4242 }
        : m.type === 'render' ? { type: 'render', id: m.id, ok: true, pngBase64: 'AA==', restart: opts.restartOnRender, elapsedMs: 1 } : { type: m.type, id: m.id, ok: true };
      setTimeout(() => msg(JSON.stringify(out)), opts.delay ?? 5);
    },
    onMessage(cb) { msg = cb; }, onStderr(cb) { err = cb; }, onExit(cb) { exit = cb as (c: number | null) => void; },
    async kill() { /* gone */ }, crash(code) { exit(code); }, reply: () => null,
  };
  return t;
}

let current = makeFake({ delay: 30 });
previewHost.setTransportFactory(async () => current);
previewHost.setVisible(true);
const r = await Promise.all([previewHost.render({ xamlText: '1' }), previewHost.render({ xamlText: '2' }), previewHost.render({ xamlText: '3' })]);
eq('queue: first runs, middle is cancelled, last wins', r.map((x) => (x.cancelled ? 'c' : x.ok ? 'ok' : 'bad')), ['ok', 'c', 'ok']);
eq('queue: only two renders reached the host', current.sent.filter((m) => m.type === 'render').length, 2);
eq('client: single hello, state ready', [current.sent.filter((m) => m.type === 'hello').length, usePreviewHost.getState().state], [1, 'ready']);

current = makeFake({ restartOnRender: true });
await previewHost.stop('test');
await previewHost.render({ xamlText: 'x' });
await sleep(30);
eq('restart hint: host stopped after delivering the result', usePreviewHost.getState().state, 'stopped');
const again = makeFake();
current = again;
const r2 = await previewHost.render({ xamlText: 'y' });
eq('restart hint: next render starts a fresh host', [r2.ok, again.sent.some((m) => m.type === 'hello')], [true, true]);

let restarted = 0;
previewHost.onRestarted(() => restarted++);
const next = makeFake();
current = next;
again.crash(1);
await sleep(900);
eq('crash: automatic restart (retry 1) re-fires onRestarted', [restarted, usePreviewHost.getState().state, usePreviewHost.getState().retries], [1, 'ready', 1]);

await previewHost.stop('test');
current = makeFake({ failHello: true });
const bad = await previewHost.render({ xamlText: 'z' });
const st = usePreviewHost.getState();
eq('runtime missing: offline result + precise state/message', [bad.offline, st.state, /\.NET 8\+ Desktop Runtime/.test(st.message ?? ''), !!st.help?.command], [true, 'runtimeMissing', true, true]);

await previewHost.stop('test');
current = makeFake({ protocol: 7 });
const proto = await previewHost.test();
eq('protocol mismatch is reported', [proto.ok, /protocol 7/.test(proto.text)], [false, true]);

previewHost.dispose();
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
