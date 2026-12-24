import { platform } from '@/app/services';
import { createLogger } from '@/core/log';
import { highestDesktopMajor } from '../preview/runtimeDetect';
import { isPowerSave } from '@/features/resources/powerSave';
import { isTrusted } from '@/features/trust/trustCore';
import { join } from '@/platform/path';
import type { Catalog } from '../catalog/catalog';
import { validateCatalogFile } from '../catalog/index';
import type { CatalogFile, PropDef } from '../catalog/schema';
import { locateHost } from '../preview/hostClient';

const log = createLogger('xaml.reflect');

/**
 * Reflection catalog. The built-in catalog is hand-written and can never cover all of WPF (or any third-party control
 * library). On Windows the companion host (`XamlPreviewHost.exe --dump-catalog`) reflects the installed WPF assemblies —
 * and, in trusted workspaces, the project's build output — into the same JSON format as user catalogs, which is layered
 * ADDITIVELY over the built-in catalog (hand-written docs win). The project layer belongs to one workspace and one build:
 * it is replaced or removed, never accumulated. Results are cached under the app-data directory keyed by
 * the host exe (WPF) or the DLL set (project), so the host only runs when something changed.
 */

export interface ReflectResult { ok: boolean; types: number; message: string }

const KIND_OF_TYPE: Record<string, PropDef['kind']> = {
  bool: 'bool', 'bool?': 'bool', double: 'double', int: 'int', string: 'string', Brush: 'brush', Thickness: 'thickness', GridLength: 'gridlength',
  Color: 'color', FontFamily: 'font', Uri: 'uri', ImageSource: 'uri',
  // W2 WP-E: well-known WPF value types whose TypeConverter grammar we can validate (service/values.ts)
  CornerRadius: 'cornerRadius', Point: 'point', Size: 'size', Rect: 'rect', Duration: 'duration', TimeSpan: 'duration', KeyTime: 'duration', Geometry: 'geometry', StreamGeometry: 'geometry', PathGeometry: 'geometry',
};
const SKIP_DLL = /^(System\.|Microsoft\.|Presentation|WindowsBase|netstandard|mscorlib|UIAutomation|ReachFramework|DirectWriteForwarder|Accessibility|api-ms|clrcompression|clrjit|coreclr|hostfxr|hostpolicy|createdump|D3DCompiler|vcruntime|msvcp|ucrt|WindowsFormsIntegration)/i;
const MAX_DLLS = 60;
const WPF_LAYER = 'reflect:wpf';
const PROJECT_LAYER = 'reflect:project';
const inflight = new Map<string, Promise<ReflectResult>>();
const queued = new Map<string, Promise<ReflectResult>>();
/** The workspace each catalog shows reflected project data for; a slower load of another one is discarded. */
const wanted = new WeakMap<Catalog, string>();

/** Removes the project layer at once (workspace switch) and discards loads still running for it. */
export function clearProjectReflection(catalog: Catalog): void {
  wanted.delete(catalog);
  catalog.setLayer(PROJECT_LAYER, undefined);
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function decorate(file: CatalogFile): CatalogFile {
  for (const t of file.types ?? []) {
    for (const d of Object.values(t.props ?? {})) {
      const kind = KIND_OF_TYPE[d.type];
      if (kind && !d.kind) d.kind = kind;
    }
  }
  return file;
}

async function readCatalog(path: string): Promise<(CatalogFile & { kkKey?: string }) | null> {
  try {
    const bytes = await platform().fs.readBytes(path);
    const v = validateCatalogFile(JSON.parse(new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '')), path);
    return typeof v === 'string' ? null : (v as CatalogFile & { kkKey?: string });
  } catch {
    return null;
  }
}

async function runDump(host: string, out: string, assemblies: string[]): Promise<boolean> {
  const args = ['--dump-catalog', out];
  for (const a of assemblies) args.push('--assembly', a);
  try {
    const r = await platform().process.run({ command: host, args, timeoutMs: 90_000 });
    if (r.code !== 0) log.warn(`dump-catalog exited with ${r.code ?? 'no code'}: ${r.stderr.slice(-300)}`);
    else if (r.stderr.includes('catalog: skipped')) log.warn(`dump-catalog skipped items:\n${r.stderr.slice(-4000)}`);
    return r.code === 0;
  } catch (e) {
    log.warn('dump-catalog failed to start', e);
    return false;
  }
}

/** Newest `bin/<config>/<tfm>` folders under the workspace (depth ≤ 4, bounded) and their candidate DLLs. */
async function projectDlls(root: string): Promise<{ files: string[]; sig: string }> {
  const fs = platform().fs;
  const binDirs: string[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth > 4 || binDirs.length >= 12) return;
    const entries = await fs.readDir(dir).catch(() => []);
    for (const e of entries) {
      if (e.kind !== 'dir' || /^(obj|node_modules|\.git|\.vs|\.idea)$/i.test(e.name)) continue;
      if (e.name.toLowerCase() === 'bin') binDirs.push(e.path);
      else await walk(e.path, depth + 1);
    }
  };
  await walk(root, 0);
  const files: { path: string; mtime: number; size: number }[] = [];
  for (const bin of binDirs) {
    const cfgs = await fs.readDir(bin).catch(() => []);
    for (const cfg of cfgs.filter((c) => c.kind === 'dir')) {
      const tfms = (await fs.readDir(cfg.path).catch(() => [])).filter((t) => t.kind === 'dir').sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 1);
      for (const tfm of tfms)
        for (const f of await fs.readDir(tfm.path).catch(() => []))
          if (f.kind === 'file' && /\.dll$/i.test(f.name) && !SKIP_DLL.test(f.name) && !/\.resources\.dll$/i.test(f.name)) files.push({ path: f.path, mtime: f.mtimeMs, size: f.size });
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  const top = files.slice(0, MAX_DLLS);
  return { files: top.map((f) => f.path), sig: top.map((f) => `${f.path}|${f.mtime}|${f.size}`).join(';') };
}

type Reflected = { file: CatalogFile } | { error: string };

async function reflectOne(host: string, cacheFile: string, key: string, assemblies: string[], label: string): Promise<Reflected> {
  let file = await readCatalog(cacheFile);
  if (!file || file.kkKey !== key) {
    if (!(await runDump(host, cacheFile, assemblies))) return { error: `${label}: the host could not reflect the assemblies` };
    file = await readCatalog(cacheFile);
    if (!file) return { error: `${label}: the host wrote no readable catalog` };
    file.kkKey = key;
    try {
      await platform().fs.writeBytes(cacheFile, new TextEncoder().encode(JSON.stringify(file)), { atomic: true });
    } catch {
      /* cache is an optimisation only */
    }
  }
  return { file: decorate(file) };
}

async function load(catalog: Catalog, root: string | undefined): Promise<ReflectResult> {
  if (!platform().system.capabilities.nativeFs) return { ok: false, types: 0, message: 'browser preview: no host' };
  if (isPowerSave()) return { ok: false, types: 0, message: 'skipped in Power Save Mode' };
  const host = await locateHost();
  if (!host) return { ok: false, types: 0, message: 'XamlPreviewHost.exe not found (catalog stays built-in)' };
  const info = await platform().system.info();
  const dir = join(info.appDataDir, 'xaml-catalog');
  await platform().fs.mkdir(dir, true).catch(() => undefined);
  const st = await platform().fs.stat(host).catch(() => null);
  // the runtime the dump will run on (newest installed Desktop Runtime, host RollForward=LatestMajor) is part of the key: a new runtime ⇒ re-dump
  const rt = await highestDesktopMajor().catch(() => undefined);
  const hostKey = `${host}|${st?.mtimeMs ?? 0}|${st?.size ?? 0}|rt${rt ?? '?'}`;
  const msgs: string[] = [];
  let total = 0;

  /** Unchanged key: the layer is already there, nothing to read or merge. */
  const apply = async (layer: string, key: string, cacheFile: string, assemblies: string[], label: string, stillWanted: () => boolean): Promise<void> => {
    if (catalog.layerKey(layer) === key) return void msgs.push(`${label}: unchanged`);
    const r = await reflectOne(host, cacheFile, key, assemblies, label);
    if ('error' in r) return void msgs.push(r.error);
    if (!stillWanted()) return void msgs.push(`${label}: discarded (the workspace changed)`);
    const n = catalog.setLayer(layer, r.file, key);
    total += n;
    msgs.push(`${label}: ${r.file.types?.length ?? 0} types reflected, ${n} added/extended`);
  };

  await apply(WPF_LAYER, hostKey, join(dir, `wpf-${hash(hostKey)}.json`), [], 'WPF', () => true);
  const current = (): boolean => wanted.get(catalog) === (root ?? '');
  const dlls = root && isTrusted() ? await projectDlls(root) : null;
  if (root && dlls && dlls.files.length > 0) await apply(PROJECT_LAYER, `${root}#${hostKey}#${dlls.sig}`, join(dir, `project-${hash(root)}.json`), dlls.files, 'Project', () => current() && isTrusted());
  else if (current()) catalog.setLayer(PROJECT_LAYER, undefined);
  return { ok: true, types: total, message: msgs.join('; ') };
}

/** WPF (always) + project/third-party assemblies (trusted workspaces only). Never throws; a no-op in the browser preview. */
export function loadReflectedCatalogs(catalog: Catalog, root: string | undefined): Promise<ReflectResult> {
  const id = root ?? '';
  if (wanted.get(catalog) !== id) {
    clearProjectReflection(catalog);
    wanted.set(catalog, id);
  }
  const running = inflight.get(id);
  if (running) {
    // the running load may have looked at the output folders before this request (a build just finished): look again
    let next = queued.get(id);
    if (!next) {
      next = running.then(() => {
        queued.delete(id);
        return wanted.get(catalog) === id ? loadReflectedCatalogs(catalog, root) : running;
      });
      queued.set(id, next);
    }
    return next;
  }
  const p = load(catalog, root)
    .catch((e): ReflectResult => ({ ok: false, types: 0, message: `failed: ${e instanceof Error ? e.message : String(e)}` }))
    .finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}
