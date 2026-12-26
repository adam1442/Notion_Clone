/** Dev-only replacement of the web platform: real fs/process through bridge.mjs. */
import type { Platform, ProcessHandle, SpawnOptions } from '@/platform/types';
import { createWebPlatform as base } from '@/platform/web/index';

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function createBridgePlatform(): Promise<Platform> {
  const ws = new WebSocket('ws://localhost:4700');
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0;
  const waiting = new Map<number, [(v: any) => void, (e: Error) => void]>();
  type Ev = { ev: string; id: string; data: any };
  const listeners = new Map<string, (e: Ev) => void>();
  const early = new Map<string, Ev[]>();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.ev) { const l = listeners.get(d.id); if (l) l(d); else early.set(d.id, [...(early.get(d.id) ?? []), d]); return; }
    const w = waiting.get(d.n); waiting.delete(d.n);
    if (d.error) w?.[1](Object.assign(new Error(d.error), { code: d.code })); else w?.[0](d.ok);
  };
  const call = <T = any>(method: string, args: unknown): Promise<T> => new Promise((r, j) => { waiting.set(++n, [r, j]); ws.send(JSON.stringify({ n, method, args })); });

  const spawn = async (o: SpawnOptions): Promise<ProcessHandle> => {
    const { id, pid } = await call('spawn', o);
    const subs = { out: new Set<any>(), err: new Set<any>(), exit: new Set<any>() };
    const log: Ev[] = [];
    let done!: (c: number | null) => void;
    const exited = new Promise<number | null>((r) => { done = r; });
    const emit = (e: Ev) => { log.push(e); const v = e.ev === 'exit' ? e.data : unb64(e.data); subs[e.ev as 'out'].forEach((f) => f(v)); if (e.ev === 'exit') done(e.data); };
    listeners.set(id, emit);
    (early.get(id) ?? []).forEach(emit);
    const on = (k: 'out' | 'err' | 'exit') => (cb: any) => { subs[k].add(cb); log.filter((e) => e.ev === k).forEach((e) => cb(k === 'exit' ? e.data : unb64(e.data))); return () => { subs[k].delete(cb); }; };
    return { id, pid, exited, onStdout: on('out'), onStderr: on('err'), onExit: on('exit'),
      write: (d) => call('stdin', { id, data: b64(typeof d === 'string' ? new TextEncoder().encode(d) : d) }),
      kill: () => call('kill', { id }) };
  };

  const p = base();
  return {
    ...p,
    fs: {
      readBytes: async (path) => unb64(await call('read', { path })),
      writeBytes: (path, data) => call('write', { path, data: b64(data) }),
      stat: (path) => call('stat', { path }),
      readDir: (path) => call('readDir', { path }),
      mkdir: (path) => call('mkdir', { path }),
      remove: (path) => call('remove', { path }),
      rename: (from, to) => call('rename', { from, to }),
      copy: (from, to) => call('copy', { from, to }),
      watch: async () => () => undefined,
    },
    process: { spawn, run: (o) => call('run', o), which: (cmd) => call('which', { cmd }) },
    search: {
      async *listFiles(root) { yield await call('list', { root }); },
      async *findInFiles(q) {
        const re = new RegExp(q.isRegex ? q.pattern : q.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), q.caseSensitive ? '' : 'i');
        const out = [];
        for (const path of await call<string[]>('list', { root: q.root })) {
          const lines = new TextDecoder().decode(unb64(await call('read', { path }))).split('\n');
          lines.forEach((t, i) => { const m = re.exec(t); if (m) out.push({ path, line: i + 1, column: m.index + 1, length: m[0].length, preview: t }); });
        }
        yield out;
      },
    },
    system: Object.assign(Object.create(p.system), {
      capabilities: { nativeFs: true, nativePty: false, nativeLsp: false },
      info: async () => ({ os: 'windows', arch: 'x64', appDataDir: '/tmp/appdata', exeDir: '/tmp/ide', portable: true, homeDir: '/tmp/work' }),
    }),
    dialog: { pickFolder: async () => '/tmp/work/ShopDemo', pickFile: async () => null, saveAs: async () => null },
  };
}
