import { platform } from '@/app/services';
import { join } from '@/platform/path';
import type { ProcessHandle } from '@/platform/types';
import { getSetting } from '@/features/settings/api';
import { exists } from '@/platform/fsUtils';

/** Thin wrapper around `ilspycmd`. One process at a time (weak machines), timeout, cancel, bounded output. */

export class IlspyMissingError extends Error {
  constructor() { super('ilspycmd was not found. Use Tools ▸ Decompiler ▸ Install ILSpy command-line tool (needs the .NET SDK), or set Settings ▸ Tools ▸ Decompiler ▸ ilspycmd executable.'); }
}

export interface IlspyRun { code: number | null; stdout: string; stderr: string; cancelled: boolean; timedOut: boolean; truncated: boolean }

const isWindows = async (): Promise<boolean> => (await platform().system.info()).os === 'windows';
export const toolDir = async (): Promise<string> => join((await platform().system.info()).appDataDir, 'tools', 'ilspycmd');

let located: string | null = null;
export function forgetIlspyLocation(): void { located = null; helpCache = null; }

/** Setting → `<data>/tools/ilspycmd` → PATH → `~/.dotnet/tools`. */
export async function locateIlspy(): Promise<string | null> {
  if (located) return located;
  const p = platform();
  const exe = (await isWindows()) ? 'ilspycmd.exe' : 'ilspycmd';
  const configured = getSetting<string>('decompile.ilspyPath').trim();
  const info = await p.system.info();
  const candidates = [configured, join(await toolDir(), exe), join(info.homeDir, '.dotnet', 'tools', exe)].filter(Boolean);
  for (const c of candidates) if (await exists(p.fs, c).catch(() => false)) return (located = c);
  const w = await p.process.which('ilspycmd').catch(() => null);
  if (w) located = w;
  return located;
}

let current: ProcessHandle | null = null;
let cancelRequested = false;
let chain: Promise<unknown> = Promise.resolve();

export function ilspyBusy(): boolean { return current !== null; }
export async function cancelIlspy(): Promise<void> {
  cancelRequested = true;
  await current?.kill(true).catch(() => undefined);
}

async function exec(args: string[], o: { timeoutMs?: number; maxBytes?: number }): Promise<IlspyRun> {
  const exe = await locateIlspy();
  if (!exe) throw new IlspyMissingError();
  cancelRequested = false;
  const timeoutMs = o.timeoutMs ?? getSetting<number>('decompile.timeoutSec') * 1000;
  const maxBytes = o.maxBytes ?? 24 * 1024 * 1024;
  const h = await platform().process.spawn({ command: exe, args, killTreeOnExit: true });
  current = h;
  const out: Uint8Array[] = [];
  const err: Uint8Array[] = [];
  let outBytes = 0;
  let truncated = false;
  let timedOut = false;
  h.onStdout((c) => {
    if (outBytes > maxBytes) { truncated = true; return; }
    outBytes += c.byteLength; out.push(c);
    if (outBytes > maxBytes) { truncated = true; void h.kill(true); }
  });
  h.onStderr((c) => { if (err.length < 400) err.push(c); });
  const timer = setTimeout(() => { timedOut = true; void h.kill(true); }, timeoutMs);
  try {
    const code = await h.exited;
    const dec = (parts: Uint8Array[]): string => { const dd = new TextDecoder('utf-8'); return parts.map((x) => dd.decode(x, { stream: true })).join(''); };
    return { code, stdout: dec(out), stderr: dec(err), cancelled: cancelRequested, timedOut, truncated };
  } finally {
    clearTimeout(timer);
    current = null;
  }
}

/** Serialised: only one ilspycmd process exists at any time. */
export function runIlspy(args: string[], o: { timeoutMs?: number; maxBytes?: number } = {}): Promise<IlspyRun> {
  const job = chain.then(() => exec(args, o), () => exec(args, o));
  chain = job.catch(() => undefined);
  return job;
}

let helpCache: string | null = null;
/** `ilspycmd --help`, cached. Flags are verified against this text instead of being assumed. */
export async function ilspyHelp(): Promise<string> {
  if (helpCache) return helpCache;
  const r = await runIlspy(['--help'], { timeoutMs: 20000, maxBytes: 200000 });
  helpCache = `${r.stdout}\n${r.stderr}`;
  return helpCache;
}
export async function ilspySupports(flag: string): Promise<boolean> { return (await ilspyHelp()).includes(flag); }

export function describeFailure(r: IlspyRun): string {
  if (r.cancelled) return 'Cancelled.';
  if (r.timedOut) return 'ilspycmd timed out (see Settings ▸ Tools ▸ Decompiler ▸ Timeout).';
  const e = r.stderr.trim().split(/\r?\n/).slice(0, 6).join('\n');
  return e || `ilspycmd exited with code ${r.code}.`;
}

async function langArgs(): Promise<string[]> {
  const v = getSetting<string>('decompile.languageVersion');
  if (!v || v === 'Latest') return [];
  return (await ilspySupports('--languageversion')) ? ['-lv', v] : [];
}

/** C# source of one type (`-t`). Nested types use `Outer+Inner`. Returns null when the type is not in the assembly. */
export async function decompileType(dll: string, typeName: string, refDirs: string[] = []): Promise<{ text: string | null; error?: string }> {
  const args = ['-t', typeName, ...(await langArgs())];
  for (const d of refDirs) args.push('-r', d);
  args.push(dll);
  const r = await runIlspy(args);
  if (r.cancelled || r.timedOut) return { text: null, error: describeFailure(r) };
  const text = r.stdout.trim();
  if (r.code !== 0 || text.length === 0) return { text: null, error: r.code === 0 ? undefined : describeFailure(r) };
  return { text: r.stdout };
}

export interface ListedType { kind: string; name: string }
const KINDS: Record<string, string> = { class: 'class', interface: 'interface', struct: 'struct', delegate: 'delegate', enum: 'enum' };

export function parseTypeList(stdout: string): ListedType[] {
  const types: ListedType[] = [];
  for (const raw of stdout.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(?:([A-Za-z]+)[:\s]+)?([\p{L}_][\p{L}\p{N}_.`+<>,]*)$/u.exec(line);
    if (!m) continue;
    types.push({ kind: KINDS[(m[1] ?? '').toLowerCase()] ?? 'type', name: m[2] });
  }
  return types;
}

/** `ilspycmd -l c -l i …`. Output format is parsed tolerantly (kind word + full name per line); verify on device. */
export async function listTypes(dll: string): Promise<{ types: ListedType[]; error?: string }> {
  const r = await runIlspy(['-l', 'c', '-l', 'i', '-l', 's', '-l', 'd', '-l', 'e', dll], { maxBytes: 12 * 1024 * 1024 });
  if (r.cancelled || r.timedOut || (r.code !== 0 && !r.stdout.trim())) return { types: [], error: describeFailure(r) };
  return { types: parseTypeList(r.stdout) };
}

export async function exportProject(dll: string, outDir: string): Promise<{ ok: boolean; message: string }> {
  await platform().fs.mkdir(outDir, true);
  const r = await runIlspy([...(await langArgs()), '-p', '-o', outDir, dll], { timeoutMs: Math.max(getSetting<number>('decompile.timeoutSec'), 300) * 1000 });
  return r.code === 0 && !r.cancelled && !r.timedOut ? { ok: true, message: `Decompiled project written to ${outDir}` } : { ok: false, message: describeFailure(r) };
}

/** `dotnet tool install|update ilspycmd --tool-path <data>/tools/ilspycmd`. */
export async function installIlspy(mode: 'install' | 'update', onLog: (line: string) => void): Promise<{ ok: boolean; message: string }> {
  const dir = await toolDir();
  const version = getSetting<string>('decompile.ilspyVersion').trim();
  const args = ['tool', mode, 'ilspycmd', '--tool-path', dir, ...(version ? ['--version', version] : [])];
  const dotnet = (await platform().process.which('dotnet').catch(() => null)) ?? 'dotnet';
  onLog(`> dotnet ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`);
  let h: ProcessHandle;
  try {
    h = await platform().process.spawn({ command: dotnet, args, killTreeOnExit: true });
  } catch (e) {
    return { ok: false, message: `Cannot start dotnet (${e instanceof Error ? e.message : String(e)}). Install the .NET SDK first.` };
  }
  let all = '';
  const feed = (c: Uint8Array): void => { const t = new TextDecoder().decode(c); all += t; for (const l of t.split(/\r?\n/)) if (l.trim()) onLog(l); };
  h.onStdout(feed); h.onStderr(feed);
  const code = await h.exited;
  forgetIlspyLocation();
  if (code === 0) return { ok: true, message: mode === 'install' ? 'ilspycmd installed.' : 'ilspycmd updated.' };
  if (/already installed/i.test(all)) return { ok: false, message: 'ilspycmd is already installed — use “Update ILSpy command-line tool”.' };
  if (/NU1202|not compatible|requires|SDK/i.test(all)) return { ok: false, message: 'The installed .NET SDK cannot install this ilspycmd version. Install a newer SDK or pin an older package version in Settings ▸ Tools ▸ Decompiler ▸ ilspycmd version.' };
  if (/Unable to load the service index|NU1301|name or service not known|No such host/i.test(all)) return { ok: false, message: 'NuGet could not be reached (offline?). Check the network or NuGet sources.' };
  return { ok: false, message: `dotnet tool ${mode} failed (exit code ${code}). See the log for details.` };
}
