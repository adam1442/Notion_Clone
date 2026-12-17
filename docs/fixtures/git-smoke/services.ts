import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
const mem = new Map<string, unknown>();
const process_ = { async spawn(o: { command: string; args: string[]; cwd?: string; env?: Record<string, string> }) {
  const p = spawn(o.command, o.args, { cwd: o.cwd, env: { ...globalThis.process.env, ...o.env } });
  const outs: ((c: Uint8Array) => void)[] = [], errs: ((c: Uint8Array) => void)[] = [];
  p.stdout.on('data', (c) => outs.forEach((f) => f(c))); p.stderr.on('data', (c) => errs.forEach((f) => f(c)));
  const exited = new Promise<number | null>((res) => p.on('close', (c) => res(c)));
  return { id: '1', pid: p.pid, write: async () => {}, kill: async () => { p.kill(); }, onStdout: (f: (c: Uint8Array) => void) => { outs.push(f); return () => {}; }, onStderr: (f: (c: Uint8Array) => void) => { errs.push(f); return () => {}; }, onExit: () => () => {}, exited };
} };
const fsx = {
  readBytes: async (p: string) => new Uint8Array(fs.readFileSync(p)), writeBytes: async (p: string, d: Uint8Array) => fs.writeFileSync(p, d),
  stat: async (p: string) => { try { const s = fs.statSync(p); return { path: p, kind: s.isDirectory() ? 'dir' : 'file', size: s.size, mtimeMs: s.mtimeMs }; } catch { return null; } },
  mkdir: async (p: string) => { fs.mkdirSync(p, { recursive: true }); }, remove: async (p: string) => { fs.rmSync(p, { recursive: true, force: true }); },
  readDir: async (p: string) => fs.readdirSync(p, { withFileTypes: true }).map((e) => ({ name: e.name, path: `${p}/${e.name}`, kind: e.isDirectory() ? 'dir' : 'file', size: 0, mtimeMs: 0 })),
};
// fake demo workspace in memory for FakeGitService
const files = new Map<string, Uint8Array>();
const demoFs = { ...fsx,
  readBytes: async (p: string) => { if (p.startsWith('C:/Demo')) { const f = files.get(p); if (f) return f; return new TextEncoder().encode(`using System;\n// ${p}\n${Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n')}\n`); } return fsx.readBytes(p); },
  writeBytes: async (p: string, d: Uint8Array) => { if (p.startsWith('C:/Demo')) files.set(p, d); else fs.writeFileSync(p, d); },
  stat: async (p: string) => (p.startsWith('C:/Demo') ? (p.endsWith('SampleSolution') || p.split('/').length < 4 || !p.includes('.') ? { path: p, kind: 'dir', size: 0, mtimeMs: 0 } : files.has(p) ? { path: p, kind: 'file', size: 1, mtimeMs: 0 } : null) : fsx.stat(p)),
  mkdir: async (p: string) => { if (!p.startsWith('C:/Demo')) fs.mkdirSync(p, { recursive: true }); },
  readDir: async (p: string) => (p.startsWith('C:/Demo') ? (p === 'C:/Demo/SampleSolution' ? ['Program.cs', 'Models.cs', 'A.cs', 'B.cs', 'C.cs', 'D.cs', 'E.cs', 'F.cs', 'G.cs', 'H.json'].map((n) => ({ name: n, path: `${p}/${n}`, kind: 'file', size: 1, mtimeMs: 0 })) : []) : fsx.readDir(p)),
};
export const platform = () => ({ process: process_, fs: demoFs, store: { get: async (k: string) => mem.get(k), set: async (k: string, v: unknown) => { mem.set(k, v); } }, system: { capabilities: { nativeFs: true } } });
export const platformReady = Promise.resolve(platform());
