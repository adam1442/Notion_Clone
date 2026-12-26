// Dev-only bridge: gives the browser build of the IDE real files and processes (Linux) for tutorial screenshots.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
const { WebSocketServer } = createRequire(process.env.PW_DIR ?? '/tmp/pw/x.js')('ws');
const procs = new Map();
const kind = (s) => (s.isDirectory() ? 'dir' : s.isSymbolicLink() ? 'symlink' : 'file');
const stat = async (p) => { try { const s = await fs.stat(p); return { path: p, kind: kind(s), size: s.size, mtimeMs: s.mtimeMs }; } catch { return null; } };
async function walk(dir, out = []) {
  for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (['bin', 'obj', '.git', 'node_modules'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, out); else out.push(p);
  }
  return out;
}
const env = (extra) => ({ ...process.env, DOTNET_ROOT: '/tmp/dotnet', PATH: `/tmp/dotnet:${process.env.PATH}`, DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', UseSharedCompilation: 'false', MSBUILDDISABLENODEREUSE: '1', DOTNET_GCConserveMemory: '7', ...extra });
const api = {
  stat: (a) => stat(a.path),
  read: async (a) => (await fs.readFile(a.path)).toString('base64'),
  write: async (a) => { await fs.mkdir(path.dirname(a.path), { recursive: true }); await fs.writeFile(a.path, Buffer.from(a.data, 'base64')); },
  readDir: async (a) => Promise.all((await fs.readdir(a.path)).map(async (n) => ({ name: n, ...(await stat(path.join(a.path, n))) }))),
  mkdir: (a) => fs.mkdir(a.path, { recursive: true }).then(() => null),
  remove: (a) => fs.rm(a.path, { recursive: true, force: true }),
  rename: (a) => fs.rename(a.from, a.to),
  copy: (a) => fs.cp(a.from, a.to, { recursive: true }),
  list: (a) => walk(a.root),
  which: async (a) => (a.cmd === 'dotnet' ? '/tmp/dotnet/dotnet' : null),
  run: (a) => new Promise((res) => execFile(a.command, a.args, { cwd: a.cwd, env: env(a.env), maxBuffer: 2e7 }, (e, stdout, stderr) => res({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, stdout, stderr }))),
  spawn: (a, ws) => new Promise((res, rej) => {
    const c = spawn(a.command, a.args, { cwd: a.cwd, env: env(a.env), detached: true });
    const id = `p${c.pid}`;
    const send = (ev, data) => ws.readyState === 1 && ws.send(JSON.stringify({ ev, id, data }));
    c.on('error', rej);
    c.on('spawn', () => { procs.set(id, c); res({ id, pid: c.pid }); });
    c.stdout.on('data', (d) => send('out', d.toString('base64')));
    c.stderr.on('data', (d) => send('err', d.toString('base64')));
    c.on('close', (code) => { procs.delete(id); send('exit', code); });
  }),
  stdin: (a) => { procs.get(a.id)?.stdin.write(Buffer.from(a.data, 'base64')); },
  kill: (a) => { const c = procs.get(a.id); if (c) try { process.kill(-c.pid, 'SIGKILL'); } catch { c.kill('SIGKILL'); } },
};
new WebSocketServer({ port: 4700 }).on('connection', (ws) => ws.on('message', async (m) => {
  const { n, method, args } = JSON.parse(m);
  try { ws.send(JSON.stringify({ n, ok: (await api[method](args, ws)) ?? null })); }
  catch (e) { ws.send(JSON.stringify({ n, error: e.message, code: e.code })); }
}));
