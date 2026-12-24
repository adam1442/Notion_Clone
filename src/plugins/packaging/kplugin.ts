import { strToU8, unzipSync, zipSync } from 'fflate';
import { decodeUtf8, parseJsonFile, validateContents } from './contents';
import { validateManifest } from './manifest';
import type { PluginManifest } from './manifestTypes';
import { formatIssues, Issues, packagePathProblem, type Issue } from './validation';

/** `.kplugin` = ZIP. Limits protect the host from hostile archives (zip bombs, zip-slip, …). */
export interface KPluginLimits {
  maxCompressedBytes: number;
  maxUncompressedBytes: number;
  maxEntries: number;
  maxFileBytes: number;
  /** Per-entry expansion ratio that is only tolerated for tiny files. */
  maxRatio: number;
}

export const DEFAULT_LIMITS: KPluginLimits = {
  maxCompressedBytes: 5 * 1024 * 1024,
  maxUncompressedBytes: 20 * 1024 * 1024,
  maxEntries: 500,
  maxFileBytes: 8 * 1024 * 1024,
  maxRatio: 200,
};

export class PackageError extends Error {
  constructor(readonly issues: Issue[], readonly warnings: Issue[] = []) {
    super(`Invalid plugin package: ${formatIssues(issues)}`);
    this.name = 'PackageError';
  }
}

export interface KPluginContents {
  manifest: PluginManifest;
  files: Map<string, Uint8Array>;
  /** Hex SHA-256 of the archive bytes. */
  sha256: string;
  warnings: Issue[];
}

export interface CentralEntry {
  name: string;
  isDir: boolean;
  method: number;
  crc: number;
  compressed: number;
  size: number;
  /** Offset of the local file header. */
  offset: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;

export function sha256Hex(bytes: Uint8Array): Promise<string> {
  return crypto.subtle.digest('SHA-256', bytes as BufferSource).then((digest) => Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(''));
}

let crcTable: Uint32Array | null = null;
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Parses the central directory ourselves: fflate does not expose symlink bits, duplicates or the declared CRC. */
export function readCentralDirectory(bytes: Uint8Array, limits: KPluginLimits, issues: Issues): CentralEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    issues.error('', 'not a ZIP archive (end-of-central-directory record not found)');
    return [];
  }
  const count = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    issues.error('', 'ZIP64 archives are not supported');
    return [];
  }
  if (count > limits.maxEntries) {
    issues.error('', `archive has ${count} entries (limit ${limits.maxEntries})`);
    return [];
  }
  if (cdOffset + cdSize > eocd) {
    issues.error('', 'corrupt central directory');
    return [];
  }
  const entries: CentralEntry[] = [];
  const seen = new Set<string>();
  const seenLower = new Map<string, string>();
  let pos = cdOffset;
  let totalSize = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== CENTRAL_SIGNATURE) {
      issues.error('', 'corrupt central directory entry');
      return [];
    }
    const madeBy = view.getUint16(pos + 4, true) >> 8;
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const crc = view.getUint32(pos + 16, true);
    const compressed = view.getUint32(pos + 20, true);
    const size = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const externalAttrs = view.getUint32(pos + 38, true);
    const offset = view.getUint32(pos + 42, true);
    const rawName = bytes.subarray(pos + 46, pos + 46 + nameLen);
    pos += 46 + nameLen + extraLen + commentLen;
    // Same rule as fflate: UTF-8 only when bit 11 is set, otherwise Latin-1.
    const name = flags & 0x800 ? decodeUtf8(rawName) : String.fromCharCode(...rawName);
    if (name === null) {
      issues.error('', 'an entry name is not valid UTF-8');
      continue;
    }
    const isDir = name.endsWith('/');
    const clean = isDir ? name.slice(0, -1) : name;
    const problem = packagePathProblem(clean);
    if (problem) {
      issues.error(JSON.stringify(name), `unsafe entry name: ${problem}`);
      continue;
    }
    if (flags & 1) issues.error(name, 'encrypted entries are not supported');
    if (method !== 0 && method !== 8) issues.error(name, `unsupported compression method ${method}`);
    const unixMode = madeBy === 3 ? externalAttrs >>> 16 : 0;
    if ((unixMode & 0o170000) === 0o120000) issues.error(name, 'symbolic links are not allowed');
    if (seen.has(name)) issues.error(name, 'duplicate entry');
    seen.add(name);
    const lower = clean.toLowerCase();
    const clash = seenLower.get(lower);
    if (clash !== undefined && clash !== name) issues.error(name, `differs only by case from "${clash}" (Windows is case-insensitive)`);
    seenLower.set(lower, name);
    if (!isDir) {
      if (size > limits.maxFileBytes) issues.error(name, `is larger than ${limits.maxFileBytes / 1024 / 1024} MiB`);
      if (size > 1024 * 1024 && compressed > 0 && size / compressed > limits.maxRatio) issues.error(name, 'compression ratio is suspiciously high (zip bomb?)');
      totalSize += size;
    }
    entries.push({ name, isDir, method, crc, compressed, size, offset });
  }
  if (totalSize > limits.maxUncompressedBytes) issues.error('', `archive expands to ${totalSize} bytes (limit ${limits.maxUncompressedBytes})`);
  return entries;
}

/**
 * Reads and fully validates a `.kplugin` archive. Throws `PackageError` with precise messages; on success every
 * file the manifest references exists and passed its content checks.
 */
export async function readKPlugin(bytes: Uint8Array, limits: KPluginLimits = DEFAULT_LIMITS): Promise<KPluginContents> {
  const issues = new Issues();
  if (bytes.length > limits.maxCompressedBytes) throw new PackageError([{ path: '', message: `archive is larger than ${limits.maxCompressedBytes / 1024 / 1024} MiB` }]);
  const entries = readCentralDirectory(bytes, limits, issues);
  if (!issues.ok) throw new PackageError(issues.errors);
  const table = new Map(entries.map((e) => [e.name, e]));

  // Only declared, already validated entries are inflated, each into a buffer capped at its declared size.
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes, { filter: (file) => table.has(file.name) && !table.get(file.name)!.isDir });
  } catch (e) {
    throw new PackageError([{ path: '', message: `cannot decompress: ${e instanceof Error ? e.message : String(e)}` }]);
  }
  const files = new Map<string, Uint8Array>();
  for (const entry of entries) {
    if (entry.isDir) continue;
    const data = raw[entry.name];
    if (!data || data.length !== entry.size || crc32(data) !== entry.crc) {
      issues.error(entry.name, 'is corrupt (size or CRC mismatch)');
      continue;
    }
    files.set(entry.name, data);
  }
  if (!issues.ok) throw new PackageError(issues.errors);

  const manifestBytes = files.get('plugin.json');
  if (!manifestBytes) throw new PackageError([{ path: 'plugin.json', message: 'is missing from the package root' }]);
  const parsed = parseJsonFile(manifestBytes, 'plugin.json', issues);
  if (!issues.ok) throw new PackageError(issues.errors);
  const result = validateManifest(parsed);
  if (!result.ok || !result.manifest) throw new PackageError(result.errors, result.warnings);
  const contentIssues = new Issues();
  validateContents(result.manifest, files, contentIssues);
  if (!contentIssues.ok) throw new PackageError(contentIssues.errors, [...result.warnings, ...contentIssues.warnings]);
  return { manifest: result.manifest, files, sha256: await sha256Hex(bytes), warnings: [...result.warnings, ...contentIssues.warnings] };
}

/** Deterministic ZIP writer (fixed timestamps, sorted entries). Used by the SDK and by tests. */
export function writeKPlugin(files: Record<string, Uint8Array | string>): Uint8Array {
  const FIXED_MTIME = 315532800000; // 1980-01-01, the DOS epoch
  const input: Record<string, [Uint8Array, { level: 6; mtime: number }]> = {};
  for (const name of Object.keys(files).sort()) {
    const value = files[name];
    input[name] = [typeof value === 'string' ? strToU8(value) : value, { level: 6, mtime: FIXED_MTIME }];
  }
  return zipSync(input);
}
