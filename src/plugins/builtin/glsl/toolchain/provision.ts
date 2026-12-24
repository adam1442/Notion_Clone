// Installs pinned Khronos tool archives into `<data>/tools/shader-tools/<package>/<version>/`.
// Download → verify SHA-256 against the manifest → extract only the listed files → write a ready marker with the hash
// of every extracted file, which is checked again before a later session uses it.
import { inflate, inflateSync } from 'fflate';
import { join } from '@/platform/path';
import type { FileSystemService, ProcessService, UpdaterService } from '@/platform/types';
import { crc32, readCentralDirectory, sha256Hex } from '@/plugins/packaging/kplugin';
import { Issues } from '@/plugins/packaging/validation';
import manifestJson from './tools-manifest.json';
import type { ToolId } from './types';

export interface ToolPackage {
  id: string;
  title: string;
  version: string;
  url: string;
  sha256: string;
  size: number;
  license: string;
  origin: string;
  /** Tool id → path inside the archive. */
  tools: Partial<Record<ToolId, string>>;
  /** Further files that must be extracted next to them. */
  extra: string[];
}

export const PACKAGES = manifestJson.packages as ToolPackage[];

export interface ProvisionEnv {
  fs: FileSystemService;
  process: ProcessService;
  dataDir(): Promise<string>;
  packages?: ToolPackage[];
}

export interface InstallEnv extends ProvisionEnv {
  updater: UpdaterService;
}

export type InstallPhase = 'download' | 'verify' | 'extract' | 'done';
export interface InstallProgress {
  package: string;
  phase: InstallPhase;
  received: number;
  total: number;
}

interface ReadyMarker {
  version: string;
  archiveSha256: string;
  /** Archive path → SHA-256 of the extracted file. */
  files: Record<string, string>;
}

const MARKER = 'ready.json';
const LIMITS = { maxCompressedBytes: 400 << 20, maxUncompressedBytes: 2 ** 31, maxEntries: 5000, maxFileBytes: 512 << 20, maxRatio: 500 };

const packagesOf = (env: ProvisionEnv): ToolPackage[] => env.packages ?? PACKAGES;
export const toolsRoot = async (env: ProvisionEnv): Promise<string> => join(await env.dataDir(), 'tools', 'shader-tools');
const packageDir = async (env: ProvisionEnv, p: ToolPackage): Promise<string> => join(await toolsRoot(env), p.id, p.version);

/** Verified hashes per marker path, so executables are hashed once per session. */
const verified = new Set<string>();

async function readMarker(env: ProvisionEnv, dir: string): Promise<ReadyMarker | null> {
  try {
    return JSON.parse(new TextDecoder().decode(await env.fs.readBytes(join(dir, MARKER)))) as ReadyMarker;
  } catch {
    return null;
  }
}

async function verifyInstalled(env: ProvisionEnv, p: ToolPackage, dir: string): Promise<string | null | 'absent'> {
  const marker = await readMarker(env, dir);
  if (!marker) return 'absent';
  if (marker.archiveSha256 !== p.sha256) return 'absent';
  const key = `${dir}|${p.sha256}`;
  if (verified.has(key)) return null;
  for (const [file, hash] of Object.entries(marker.files)) {
    const bytes = await env.fs.readBytes(join(dir, file)).catch(() => null);
    if (!bytes || (await sha256Hex(bytes)) !== hash) return `${p.title}: ${file} is missing or was modified after installation. Reinstall the tools.`;
  }
  verified.add(key);
  return null;
}

export async function provisionedTools(env: ProvisionEnv): Promise<{ tools: Partial<Record<ToolId, string>>; problems: Partial<Record<ToolId, string>>; installed: string[] }> {
  const tools: Partial<Record<ToolId, string>> = {};
  const problems: Partial<Record<ToolId, string>> = {};
  const installed: string[] = [];
  for (const p of packagesOf(env)) {
    const dir = await packageDir(env, p);
    const state = await verifyInstalled(env, p, dir);
    if (state === 'absent') continue;
    for (const [id, file] of Object.entries(p.tools) as [ToolId, string][]) {
      if (state === null) tools[id] = join(dir, file);
      else problems[id] = state;
    }
    if (state === null) installed.push(p.id);
  }
  return { tools, problems, installed };
}

const abortError = (): Error => new DOMException('Installation cancelled', 'AbortError');

function inflateAsync(data: Uint8Array, size: number): Promise<Uint8Array> {
  // A worker keeps the UI responsive for multi-megabyte executables; node tests have no Worker.
  if (typeof Worker === 'undefined') return Promise.resolve(inflateSync(data, { out: new Uint8Array(size) }));
  return new Promise((resolve, reject) => inflate(data.slice(), { size }, (error, out) => (error ? reject(error) : resolve(out))));
}

/** Extracts exactly `wanted` from the archive; names are validated (zip-slip) and every file is CRC-checked. */
export async function extractFiles(archive: Uint8Array, wanted: readonly string[]): Promise<Map<string, Uint8Array>> {
  const issues = new Issues();
  const entries = readCentralDirectory(archive, LIMITS, issues);
  if (!issues.ok) throw new Error(`The archive was rejected: ${issues.errors[0].path} ${issues.errors[0].message}`);
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const out = new Map<string, Uint8Array>();
  for (const name of wanted) {
    const entry = entries.find((e) => e.name === name && !e.isDir);
    if (!entry) throw new Error(`The archive does not contain ${name}.`);
    const header = entry.offset;
    if (header + 30 > archive.length || view.getUint32(header, true) !== 0x04034b50) throw new Error(`Corrupt archive entry: ${name}`);
    const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
    const raw = archive.subarray(start, start + entry.compressed);
    const data = entry.method === 0 ? raw.slice() : await inflateAsync(raw, entry.size);
    if (data.length !== entry.size || crc32(data) !== entry.crc) throw new Error(`Corrupt archive entry: ${name}`);
    out.set(name, data);
  }
  return out;
}

export async function installPackage(env: InstallEnv, p: ToolPackage, onProgress: (progress: InstallProgress) => void, signal?: AbortSignal): Promise<void> {
  const report = (phase: InstallPhase, received = 0, total = p.size): void => onProgress({ package: p.id, phase, received, total });
  const zip = join(await env.dataDir(), 'cache', 'updates', `shader-tools-${p.id}-${p.version}.zip`);
  const dir = await packageDir(env, p);
  try {
    if (signal?.aborted) throw abortError();
    await env.fs.mkdir(join(await env.dataDir(), 'cache', 'updates'), true);
    report('download');
    await env.updater.download({ url: p.url, dest: zip, maxBytes: p.size + 1024, signal, onProgress: (x) => report('download', x.received, x.total || p.size) });
    if (signal?.aborted) throw abortError();
    report('verify');
    const bytes = await env.fs.readBytes(zip);
    const hash = await sha256Hex(bytes);
    if (hash !== p.sha256) throw new Error(`SHA-256 mismatch for ${p.title}: expected ${p.sha256}, got ${hash}. The download was discarded.`);
    report('extract');
    const files = await extractFiles(bytes, [...Object.values(p.tools), ...p.extra]);
    await env.fs.remove(dir, { recursive: true }).catch(() => undefined);
    const marker: ReadyMarker = { version: p.version, archiveSha256: p.sha256, files: {} };
    for (const [name, data] of files) {
      if (signal?.aborted) throw abortError();
      const target = join(dir, name);
      await env.fs.mkdir(target.slice(0, target.lastIndexOf('/')), true);
      await env.fs.writeBytes(target, data);
      marker.files[name] = await sha256Hex(data);
    }
    // Written last: a partly extracted folder is never considered installed.
    await env.fs.writeBytes(join(dir, MARKER), new TextEncoder().encode(JSON.stringify(marker, null, 2)), { atomic: true });
    report('done', p.size);
  } catch (e) {
    await env.fs.remove(dir, { recursive: true }).catch(() => undefined);
    throw signal?.aborted ? abortError() : e;
  } finally {
    await env.fs.remove(zip, { recursive: true }).catch(() => undefined);
  }
}

export async function uninstallPackage(env: ProvisionEnv, p: ToolPackage): Promise<void> {
  const dir = join(await toolsRoot(env), p.id);
  for (const key of [...verified]) if (key.startsWith(dir)) verified.delete(key);
  if (await env.fs.stat(dir)) await env.fs.remove(dir, { recursive: true });
}
