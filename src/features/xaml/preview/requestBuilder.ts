import { platform } from '@/app/services';
import { dirname, join } from '@/platform/path';
import { parseXaml } from '../parser/parse';
import { fkey } from '../project/resources/resourceIndex';
import type { WpfProject } from '../project/core/project';
import type { PreviewBackground, RenderRequest } from './protocol';
import { pvLoadAssemblies, pvMaxSize, pvPromotion, pvThresholdKb } from './settings';
import { confirmAssemblyTrust, isAssemblyTrusted } from './trust';

export interface ViewParams { width?: number; height?: number; dpi: number; background: PreviewBackground }
export interface BuiltRequest {
  req: RenderRequest;
  /** Normalised keys of the files this render depends on (App.xaml + merged dictionaries); saving one re-renders. */
  deps: Set<string>;
  needsBuild: boolean;
  csproj?: string;
  notes: string[];
}

const MAX_DICTS = 64;
const MAX_DEPTH = 5;

async function projectFor(path: string): Promise<WpfProject | undefined> {
  try {
    const { getRuntime } = await import('../project/runtime/service');
    const rt = getRuntime();
    return rt ? (rt.projectFor(path) ?? (await rt.ensureProject(path))) : undefined;
  } catch {
    return undefined;
  }
}

/** Merged dictionaries of the buffer, dependencies first (later wins on the host), resolved by the ResourceIndex. */
export function resolveDictionaries(p: WpfProject, path: string, text: string, appPath?: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>([fkey(path), ...(appPath ? [fkey(appPath)] : [])]);
  const visit = (file: ReturnType<WpfProject['res']['scanLive']> | undefined, from: string, depth: number): void => {
    if (!file || depth > MAX_DEPTH) return;
    for (const d of file.dicts) {
      for (const m of d.merged) {
        const r = p.res.resolveSource(m.source, from, p.env());
        if (!r.path || seen.has(fkey(r.path)) || out.length >= MAX_DICTS) continue;
        seen.add(fkey(r.path));
        visit(r.file ?? p.res.getFile(r.path), r.path, depth + 1);
        out.push(r.path);
      }
    }
  };
  visit(p.res.scanLive(path, parseXaml(text, 0)), path, 0);
  return out;
}

const exists = async (path: string): Promise<number | null> => {
  try {
    const s = await platform().fs.stat(path);
    return s ? s.mtimeMs : null;
  } catch {
    return null;
  }
};

/** Newest bin/<Debug|Release>/<tfm>/<assembly>.dll, else `dotnet msbuild -getProperty:TargetPath`. */
export async function findOutputAssembly(root: string, assembly: string, csproj: string): Promise<string | null> {
  const fs = platform().fs;
  let best: { path: string; m: number } | null = null;
  for (const cfg of ['Debug', 'Release']) {
    let entries;
    try {
      entries = await fs.readDir(join(root, 'bin', cfg));
    } catch {
      continue;
    }
    for (const e of entries) {
      if (e.kind !== 'dir') continue;
      for (const ext of ['.dll', '.exe']) {
        const f = join(e.path, `${assembly}${ext}`);
        const m = await exists(f);
        if (m !== null && (!best || m > best.m)) best = { path: f, m };
      }
    }
  }
  if (best) return best.path;
  try {
    const r = await platform().process.run({ command: 'dotnet', args: ['msbuild', csproj, '-getProperty:TargetPath', '-nologo'], cwd: root, timeoutMs: 25_000 });
    const p = r.stdout.trim().split(/\r?\n/).pop()?.trim();
    if (r.code === 0 && p && (await exists(p)) !== null) return p.replace(/\\/g, '/');
  } catch { /* dotnet not available */ }
  return null;
}

let tempDir: string | undefined;
async function ensureTempDir(): Promise<string | undefined> {
  if (tempDir) return tempDir;
  if (!platform().system.capabilities.nativeFs) return undefined;
  try {
    const info = await platform().system.info();
    const d = join(info.appDataDir, 'xaml-preview-tmp');
    await platform().fs.mkdir(d, true);
    tempDir = d;
  } catch { /* inline PNGs only */ }
  return tempDir;
}

/** Assembles the render request from the live buffer + the project model. Assemblies only when opted in AND trusted (user is asked once). */
export async function buildRequest(path: string, text: string, view: ViewParams, opts: { askTrust: boolean }): Promise<BuiltRequest> {
  const p = await projectFor(path);
  const deps = new Set<string>();
  const notes: string[] = [];
  const max = pvMaxSize();
  const req: RenderRequest = {
    xamlText: text, xamlPath: path, loadAssemblies: false, trusted: false, dpi: Math.round(96 * view.dpi / 100), background: 'transparent',
    width: view.width ? Math.min(max, view.width) : undefined, height: view.height ? Math.min(max, view.height) : undefined,
    options: { promoteDesignAttributes: pvPromotion(), tolerateUnknownTypes: true, assignUids: true, pngInlineLimitKb: pvThresholdKb(), tempDir: await ensureTempDir() },
  };
  let needsBuild = false;
  let csproj: string | undefined;
  if (p) {
    req.projectDir = p.info.root;
    const app = p.res.appFile()?.path;
    if (app) {
      req.appXamlPath = app;
      deps.add(fkey(app));
    }
    try {
      const dicts = resolveDictionaries(p, path, text, app);
      if (dicts.length) req.resourceDictionaries = dicts;
      for (const d of dicts) deps.add(fkey(d));
    } catch { notes.push('Could not resolve merged dictionaries; the host resolves them itself.'); }
    csproj = p.info.path;
    if (pvLoadAssemblies()) {
      const trusted = (await isAssemblyTrusted(p.info.root)) || (opts.askTrust && (await confirmAssemblyTrust(p.info.root)));
      if (trusted) {
        const dll = await findOutputAssembly(p.info.root, p.info.assembly, p.info.path);
        if (dll) Object.assign(req, { loadAssemblies: true, trusted: true, assemblyPaths: [dll], assemblyDirs: [dirname(dll)] });
        else {
          needsBuild = true;
          notes.push('Project assemblies are not built yet.');
        }
      } else notes.push('Project assemblies are not loaded (workspace not confirmed).');
    }
  } else notes.push('No WPF project found for this file; rendering with the file only.');
  return { req, deps, needsBuild, csproj, notes };
}
