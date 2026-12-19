import { platform } from '@/app/services';
import { basename, dirname, join, normalize } from '@/platform/path';
import { exists, readText } from '@/platform/fsUtils';
import { getSetting } from '@/features/settings/api';
import { parseRuntimes, compareVersions, type RuntimeInfo } from '../dotnet/dotnetInfo';
import { modelFor } from '../project/projectStore';
import { decompileType } from './ilspy';
import { putCached, readCached } from './cache';

/** Resolves which DLL owns a type: `dotnet msbuild -getItem:ReferencePath`, else `obj/project.assets.json` + NuGet folders. */

export interface RefAssembly { path: string; name: string }
const simple = (p: string): string => basename(p).replace(/\.(dll|exe)$/i, '');

let runtimeCache: RuntimeInfo[] | null = null;
export async function dotnetRuntimes(): Promise<RuntimeInfo[]> {
  if (runtimeCache) return runtimeCache;
  const r = await platform().process.run({ command: 'dotnet', args: ['--list-runtimes'], timeoutMs: 15000 }).catch(() => null);
  runtimeCache = r && r.code === 0 ? parseRuntimes(r.stdout) : [];
  return runtimeCache;
}

const refCache = new Map<string, { at: number; refs: RefAssembly[] }>();
const REF_TTL = 10 * 60 * 1000;

async function viaMsbuild(project: string, tfm?: string): Promise<RefAssembly[]> {
  const args = ['msbuild', project, '-nologo', '-t:ResolveAssemblyReferences', '-getItem:ReferencePath', ...(tfm ? [`-p:TargetFramework=${tfm}`] : [])];
  const r = await platform().process.run({ command: 'dotnet', args, cwd: dirname(project), timeoutMs: 120000 });
  if (r.code !== 0) return [];
  const i = r.stdout.indexOf('{');
  if (i < 0) return [];
  const j = JSON.parse(r.stdout.slice(i)) as { Items?: { ReferencePath?: { Identity?: string }[] } };
  return (j.Items?.ReferencePath ?? []).filter((x): x is { Identity: string } => !!x.Identity).map((x) => ({ path: normalize(x.Identity), name: simple(x.Identity) }));
}

interface Assets { targets?: Record<string, Record<string, { type?: string; compile?: Record<string, unknown> }>>; packageFolders?: Record<string, unknown> }
async function viaAssets(project: string, tfm?: string): Promise<RefAssembly[]> {
  const fs = platform().fs;
  const file = join(dirname(project), 'obj', 'project.assets.json');
  if (!(await exists(fs, file))) return [];
  const j = JSON.parse(await readText(fs, file)) as Assets;
  const keys = Object.keys(j.targets ?? {});
  const key = keys.find((k) => k === tfm) ?? keys.find((k) => !tfm || k.startsWith(tfm)) ?? keys[0];
  if (!key || !j.targets) return [];
  const folders = Object.keys(j.packageFolders ?? {}).map(normalize);
  const out: RefAssembly[] = [];
  for (const [lib, v] of Object.entries(j.targets[key])) {
    if (v.type !== 'package') continue;
    const [id, ver] = lib.split('/');
    for (const rel of Object.keys(v.compile ?? {})) {
      if (rel.endsWith('_._')) continue;
      for (const f of folders) {
        const p = join(f, id.toLowerCase(), ver, rel);
        if (await exists(fs, p).catch(() => false)) { out.push({ path: p, name: simple(p) }); break; }
      }
    }
  }
  return out;
}

/** Reference assemblies of a project (cached 10 min, max 6 projects). */
export async function referencePaths(project: string): Promise<{ refs: RefAssembly[]; source: 'msbuild' | 'assets' | 'none' }> {
  const hit = refCache.get(project);
  if (hit && Date.now() - hit.at < REF_TTL) return { refs: hit.refs, source: 'msbuild' };
  const tfms = modelFor(project)?.targetFrameworks ?? [];
  const tfm = tfms.length > 1 ? tfms[tfms.length - 1] : undefined;
  let refs: RefAssembly[] = [];
  let source: 'msbuild' | 'assets' | 'none' = 'none';
  try { refs = await viaMsbuild(project, tfm); if (refs.length) source = 'msbuild'; } catch { refs = []; }
  if (!refs.length) { try { refs = await viaAssets(project, tfm); if (refs.length) source = 'assets'; } catch { refs = []; } }
  if (refs.length) {
    if (refCache.size >= 6) refCache.delete(refCache.keys().next().value as string);
    refCache.set(project, { at: Date.now(), refs });
  }
  return { refs, source };
}
export const forgetReferences = (): void => refCache.clear();

/** Reference-pack and NuGet `ref/` assemblies hold signatures only; swap in the shared-runtime / `lib/` implementation when one exists. */
export async function implementationFor(ref: string): Promise<string> {
  if (!getSetting<boolean>('decompile.preferRuntimeAssemblies')) return ref;
  const fs = platform().fs;
  const p = normalize(ref);
  const pack = /\/packs\/(Microsoft\.[\w.]+?)\.Ref\/([^/]+)\/ref\//i.exec(p);
  if (pack) {
    const major = pack[2].split('.')[0];
    const rts = (await dotnetRuntimes()).filter((r) => r.name.toLowerCase() === pack[1].toLowerCase() && r.version.startsWith(`${major}.`)).sort((a, b) => compareVersions(b.version, a.version));
    for (const rt of rts) { const c = join(rt.path, rt.version, basename(p)); if (await exists(fs, c).catch(() => false)) return c; }
    return ref;
  }
  const n = /^(.*\/)ref\/([^/]+)\/([^/]+)$/i.exec(p);
  if (n) {
    const same = join(n[1], 'lib', n[2], n[3]);
    if (await exists(fs, same).catch(() => false)) return same;
    try {
      const dirs = (await fs.readDir(join(n[1], 'lib'))).filter((d) => d.kind === 'dir').map((d) => d.name).sort().reverse();
      for (const d of dirs) { const c = join(n[1], 'lib', d, n[3]); if (await exists(fs, c).catch(() => false)) return c; }
    } catch { /* no lib folder */ }
  }
  return ref;
}

/** All implementation assemblies of the newest shared runtime(s): used when no project references are known (and for `System.Private.CoreLib`). */
export async function runtimeAssemblies(): Promise<RefAssembly[]> {
  const rts = (await dotnetRuntimes()).filter((r) => /^Microsoft\.(NETCore|WindowsDesktop)\.App$/.test(r.name));
  const best = new Map<string, RuntimeInfo>();
  for (const r of rts) { const cur = best.get(r.name); if (!cur || compareVersions(r.version, cur.version) > 0) best.set(r.name, r); }
  const out: RefAssembly[] = [];
  for (const r of best.values()) {
    try { for (const e of await platform().fs.readDir(join(r.path, r.version))) if (e.kind === 'file' && /\.dll$/i.test(e.name)) out.push({ path: e.path, name: simple(e.path) }); } catch { /* missing */ }
  }
  return out;
}

/** Candidate DLLs for `Namespace.Type`, best guess first: assembly name = namespace prefix, then CoreLib, then same top-level namespace. */
export function rankCandidates(typeName: string, refs: RefAssembly[]): RefAssembly[] {
  const score = (r: RefAssembly): number => {
    if (typeName.startsWith(`${r.name}.`)) return 1000 + r.name.length;
    if (r.name === 'System.Private.CoreLib' && /^(System|Microsoft)\./.test(typeName)) return 500;
    if (r.name === 'mscorlib' && /^System\./.test(typeName)) return 400;
    const top = typeName.split('.')[0];
    return r.name.split('.')[0] === top ? 10 : 0;
  };
  const seen = new Set<string>();
  return refs.map((r) => ({ r, s: score(r) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.r).filter((r) => (seen.has(r.path) ? false : (seen.add(r.path), true)));
}

export interface DecompiledType { path: string; text: string; dll: string; typeName: string; fromCache: boolean }

/** Tries type-name candidates × ranked assemblies (bounded), using the on-disk cache first. */
export async function decompileFirstMatch(typeNames: string[], refs: RefAssembly[], onStatus?: (s: string) => void): Promise<{ result?: DecompiledType; error?: string; tried: number }> {
  const limit = getSetting<number>('decompile.maxCandidates');
  const all = refs.length ? refs : await runtimeAssemblies();
  const core = (await runtimeAssemblies()).filter((r) => r.name === 'System.Private.CoreLib');
  const pool = [...all, ...core];
  let tried = 0;
  let lastError: string | undefined;
  for (const typeName of typeNames) {
    const dlls: string[] = [];
    for (const r of rankCandidates(typeName, pool)) { const impl = await implementationFor(r.path); if (!dlls.includes(impl)) dlls.push(impl); }
    for (const dll of dlls) {
      if (tried >= limit) return { error: lastError, tried };
      const cached = await readCached(dll, typeName).catch(() => null);
      if (cached) return { result: { path: cached.path, text: cached.text, dll, typeName, fromCache: true }, tried };
      tried++;
      onStatus?.(`Decompiling ${typeName} from ${basename(dll)}…`);
      const r = await decompileType(dll, typeName, [dirname(dll)]);
      if (r.error) lastError = r.error;
      if (r.text) return { result: { path: await putCached(dll, typeName, r.text), text: r.text, dll, typeName, fromCache: false }, tried };
    }
  }
  return { error: lastError, tried };
}

/** Where NuGet unpacks packages (NUGET_PACKAGES or `~/.nuget/packages`). */
export async function nugetRoot(): Promise<string> {
  const env = await platform().system.env().catch(() => ({} as Record<string, string>));
  const fromEnv = env.NUGET_PACKAGES ?? env.nuget_packages;
  return fromEnv ? normalize(fromEnv) : join((await platform().system.info()).homeDir, '.nuget', 'packages');
}

/** DLLs of `<root>/<id>/<version>/lib/<best tfm>/` (highest TFM folder by name). */
export async function packageDlls(id: string, version: string): Promise<string[]> {
  const base = join(await nugetRoot(), id.toLowerCase(), version, 'lib');
  try {
    const dirs = (await platform().fs.readDir(base)).filter((d) => d.kind === 'dir').map((d) => d.name).sort().reverse();
    for (const d of dirs) {
      const dlls = (await platform().fs.readDir(join(base, d))).filter((e) => e.kind === 'file' && /\.dll$/i.test(e.name)).map((e) => e.path);
      if (dlls.length) return dlls;
    }
  } catch { /* package not restored */ }
  return [];
}
