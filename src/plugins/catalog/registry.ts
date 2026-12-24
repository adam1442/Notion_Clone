/**
 * Registry index format (schema v1) and its DEFENSIVE parser. See docs/plugins/REGISTRY.md.
 *
 * The registry is a static JSON document that anybody can host; the app must treat it as untrusted input:
 * unknown fields are ignored, a bad plugin / bad version is skipped with a warning (one bad entry never breaks
 * the list), and nothing from `JSON.parse` leaks out as `any` — every field is validated and narrowed here.
 */
import { PERMISSIONS, type Permission } from '../api/types';
import { CATEGORIES } from '../packaging/manifestTypes';
import { compare, isValidRange, isValidVersion, maxVersion } from '../semver';

export const REGISTRY_SCHEMA = 1;
/** Hard limits: a registry must not be able to exhaust memory or the UI. */
export const MAX_PLUGINS_PER_INDEX = 20_000;
export const MAX_VERSIONS_PER_PLUGIN = 200;
export const MAX_SHARDS = 16;
export const MAX_PACKAGE_BYTES = 5 * 1024 * 1024;
export const MAX_ICON_BYTES = 64 * 1024;

export type RegistryPluginKind = 'declarative' | 'code';

export interface RegistryPublisher {
  name: string;
  id: string;
  verified: boolean;
  /** Reserved signature slot: raw Ed25519 public key (base64, 32 bytes). */
  publicKey?: string;
}

export interface RegistryVersion {
  version: string;
  engines: { kekenik: string; api: 1 };
  kind: RegistryPluginKind;
  permissions: Permission[];
  /** `https:` URL — or, in a LOCAL registry only, a path relative to the registry folder. */
  url: string;
  sha256: string;
  size: number;
  /** Epoch ms (the JSON carries an ISO date). */
  publishedAt: number;
  minAppVersion?: string;
  changelogUrl?: string;
  /** Reserved: `ed25519:<base64>` over the raw SHA-256 digest of the package. */
  signature?: string;
}

export interface RegistryPlugin {
  id: string;
  displayName: string;
  publisher: RegistryPublisher;
  description: string;
  categories: string[];
  keywords: string[];
  license?: string;
  repository?: string;
  homepage?: string;
  icon?: string;
  readmeUrl?: string;
  latest: string;
  versions: RegistryVersion[];
  preview: boolean;
  deprecated?: { reason: string; replacedBy?: string };
  recommendations: { fileExtensions: string[]; fileNames: string[] };
}

export interface RegistryIndex {
  generatedAt: number;
  plugins: RegistryPlugin[];
  /** URLs of further index shards (resolved against the index URL by the client). */
  shards: string[];
  warnings: string[];
}

export class RegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegistryError';
  }
}

export interface ParseOptions {
  /** Local registries may use package-relative paths instead of URLs. */
  allowRelativeUrls?: boolean;
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const MAX_TEXT = 4000;

type Obj = Record<string, unknown>;

const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function str(o: Obj, key: string, max = MAX_TEXT): string | undefined {
  const v = o[key];
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length > 0 && t.length <= max ? t : undefined;
}

function strList(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    if (typeof item === 'string' && item.trim() && item.length <= maxLen && out.length < maxItems) out.push(item.trim());
  }
  return out;
}

/** `https:` only, no credentials, bounded length. Returns the normalised URL or `undefined`. */
export function safeHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048) return undefined;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

/** A path inside the registry folder: forward slashes, no `..`, no drive, not absolute. */
export function safeRelativePath(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return undefined;
  const p = value.replace(/\\/g, '/');
  if (p.startsWith('/') || /^[a-zA-Z]:/.test(p) || p.includes('\0')) return undefined;
  const segments = p.split('/');
  if (segments.some((s) => s === '..' || s === '')) return undefined;
  return segments.filter((s) => s !== '.').join('/') || undefined;
}

/** `data:image/…` URI within the icon budget, or an https URL. */
export function safeIcon(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (value.startsWith('data:')) {
    return /^data:image\/(png|svg\+xml|jpeg|webp|gif)[;,]/.test(value) && value.length <= MAX_ICON_BYTES * 1.4 ? value : undefined;
  }
  return safeHttpsUrl(value);
}

function parseTime(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  if (typeof v !== 'string') return undefined;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : undefined;
}

function parseVersion(raw: unknown, opts: ParseOptions): { version?: RegistryVersion; problem?: string } {
  if (!isObject(raw)) return { problem: 'not an object' };
  const version = str(raw, 'version', 64);
  if (!version || !isValidVersion(version)) return { problem: 'invalid "version"' };
  const engines = isObject(raw.engines) ? raw.engines : undefined;
  const kekenik = engines ? str(engines, 'kekenik', 128) : undefined;
  if (!kekenik || !isValidRange(kekenik) || engines?.api !== 1) return { problem: `${version}: invalid "engines" (need { kekenik: <range>, api: 1 })` };
  const kind = raw.kind;
  if (kind !== 'declarative' && kind !== 'code') return { problem: `${version}: "kind" must be "declarative" or "code"` };
  const permissionsRaw = raw.permissions ?? [];
  if (!Array.isArray(permissionsRaw) || !permissionsRaw.every((p) => typeof p === 'string' && (PERMISSIONS as readonly string[]).includes(p))) {
    return { problem: `${version}: unknown permission` };
  }
  const permissions = Array.from(new Set(permissionsRaw as Permission[]));
  const rawUrl = raw.url;
  const url = safeHttpsUrl(rawUrl) ?? (opts.allowRelativeUrls ? safeRelativePath(rawUrl) : undefined);
  if (!url) return { problem: `${version}: "url" must be an https URL${opts.allowRelativeUrls ? ' or a relative path' : ''}` };
  const sha256 = typeof raw.sha256 === 'string' ? raw.sha256.toLowerCase() : '';
  if (!SHA256_PATTERN.test(sha256)) return { problem: `${version}: "sha256" must be 64 hex digits` };
  const size = raw.size;
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > MAX_PACKAGE_BYTES) {
    return { problem: `${version}: "size" must be an integer between 1 and ${MAX_PACKAGE_BYTES}` };
  }
  const publishedAt = parseTime(raw.publishedAt);
  if (publishedAt === undefined) return { problem: `${version}: invalid "publishedAt"` };
  const minAppVersion = str(raw, 'minAppVersion', 64);
  if (minAppVersion !== undefined && !isValidVersion(minAppVersion)) return { problem: `${version}: invalid "minAppVersion"` };
  const signature = str(raw, 'signature', 256);
  const changelogUrl = safeHttpsUrl(raw.changelogUrl);
  return {
    version: {
      version,
      engines: { kekenik, api: 1 },
      kind,
      permissions,
      url,
      sha256,
      size,
      publishedAt,
      ...(minAppVersion ? { minAppVersion } : {}),
      ...(changelogUrl ? { changelogUrl } : {}),
      ...(signature ? { signature } : {}),
    },
  };
}

/** Parses ONE plugin entry (an element of `plugins[]` or a whole `registry/plugins/<id>.json`). */
export function parseRegistryPlugin(raw: unknown, opts: ParseOptions = {}): { plugin?: RegistryPlugin; warnings: string[] } {
  const warnings: string[] = [];
  if (!isObject(raw)) return { warnings: ['plugin entry is not an object'] };
  const id = str(raw, 'id', 128);
  if (!id || !ID_PATTERN.test(id)) return { warnings: [`plugin id ${JSON.stringify(raw.id)} is invalid`] };
  const fail = (why: string): { warnings: string[] } => ({ warnings: [...warnings, `${id}: ${why}`] });
  const displayName = str(raw, 'displayName', 48);
  if (!displayName) return fail('missing or too long "displayName"');
  const description = str(raw, 'description', 500) ?? '';
  const pub = isObject(raw.publisher) ? raw.publisher : undefined;
  const publisherName = pub ? str(pub, 'name', 64) : undefined;
  if (!pub || !publisherName) return fail('missing "publisher.name"');
  const publicKey = str(pub, 'publicKey', 128);
  const publisher: RegistryPublisher = {
    name: publisherName,
    id: str(pub, 'id', 64) ?? publisherName.toLowerCase(),
    verified: pub.verified === true,
    ...(publicKey ? { publicKey } : {}),
  };
  if (!Array.isArray(raw.versions)) return fail('"versions" must be an array');
  const versions: RegistryVersion[] = [];
  const seen = new Set<string>();
  for (const v of raw.versions.slice(0, MAX_VERSIONS_PER_PLUGIN)) {
    const parsed = parseVersion(v, opts);
    if (!parsed.version) {
      warnings.push(`${id}: skipped version — ${parsed.problem}`);
    } else if (seen.has(parsed.version.version)) {
      warnings.push(`${id}: duplicate version ${parsed.version.version} skipped`);
    } else {
      seen.add(parsed.version.version);
      versions.push(parsed.version);
    }
  }
  if (versions.length === 0) return fail('no usable version');
  versions.sort((a, b) => compare(b.version, a.version));
  const declaredLatest = str(raw, 'latest', 64);
  const latest = declaredLatest && seen.has(declaredLatest) ? declaredLatest : (maxVersion(versions.map((v) => v.version)) ?? versions[0]!.version);
  if (declaredLatest && declaredLatest !== latest) warnings.push(`${id}: "latest" ${declaredLatest} has no matching version; using ${latest}`);
  const rec = isObject(raw.recommendations) ? raw.recommendations : {};
  const deprecatedRaw = isObject(raw.deprecated) ? raw.deprecated : undefined;
  const deprecatedReason = deprecatedRaw ? str(deprecatedRaw, 'reason', 300) : undefined;
  const replacedBy = deprecatedRaw ? str(deprecatedRaw, 'replacedBy', 128) : undefined;
  const icon = safeIcon(raw.icon);
  if (raw.icon !== undefined && !icon) warnings.push(`${id}: ignored invalid or oversized "icon"`);
  const license = str(raw, 'license', 64);
  const repository = safeHttpsUrl(raw.repository);
  const homepage = safeHttpsUrl(raw.homepage);
  const readmeUrl = safeHttpsUrl(raw.readmeUrl);
  return {
    plugin: {
      id,
      displayName,
      publisher,
      description,
      categories: strList(raw.categories, 6, 32).filter((c) => (CATEGORIES as readonly string[]).includes(c)),
      keywords: strList(raw.keywords, 20, 32),
      ...(license ? { license } : {}),
      ...(repository ? { repository } : {}),
      ...(homepage ? { homepage } : {}),
      ...(icon ? { icon } : {}),
      ...(readmeUrl ? { readmeUrl } : {}),
      latest,
      versions,
      preview: raw.preview === true,
      ...(deprecatedReason ? { deprecated: { reason: deprecatedReason, ...(replacedBy && ID_PATTERN.test(replacedBy) ? { replacedBy } : {}) } } : {}),
      recommendations: {
        fileExtensions: strList(rec.fileExtensions, 32, 24).map((e) => (e.startsWith('.') ? e : `.${e}`).toLowerCase()),
        fileNames: strList(rec.fileNames, 32, 64).map((n) => n.toLowerCase()),
      },
    },
    warnings,
  };
}

/** Parses an index document. Throws `RegistryError` only when the document as a whole is unusable. */
export function parseRegistryIndex(text: string, opts: ParseOptions = {}): RegistryIndex {
  if (text.trimStart().startsWith('<')) throw new RegistryError('The server returned HTML instead of a registry index (wrong URL or a captive portal?)');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new RegistryError('The registry index is not valid JSON');
  }
  if (!isObject(raw)) throw new RegistryError('The registry index must be a JSON object');
  if (raw.schema !== REGISTRY_SCHEMA) throw new RegistryError(`Unsupported registry schema ${JSON.stringify(raw.schema)} (this app understands ${REGISTRY_SCHEMA})`);
  const warnings: string[] = [];
  const plugins: RegistryPlugin[] = [];
  const ids = new Set<string>();
  const list = Array.isArray(raw.plugins) ? raw.plugins : [];
  if (raw.plugins !== undefined && !Array.isArray(raw.plugins)) warnings.push('"plugins" is not an array; ignored');
  for (const item of list.slice(0, MAX_PLUGINS_PER_INDEX)) {
    const { plugin, warnings: w } = parseRegistryPlugin(item, opts);
    warnings.push(...w);
    if (!plugin) continue;
    if (ids.has(plugin.id)) {
      warnings.push(`${plugin.id}: duplicate entry skipped`);
      continue;
    }
    ids.add(plugin.id);
    plugins.push(plugin);
  }
  if (list.length > MAX_PLUGINS_PER_INDEX) warnings.push(`index truncated to ${MAX_PLUGINS_PER_INDEX} plugins`);
  const shardList = Array.isArray(raw.indexes) ? raw.indexes : [];
  const shards = shardList.filter((s): s is string => typeof s === 'string').slice(0, MAX_SHARDS);
  return { generatedAt: parseTime(raw.generatedAt) ?? 0, plugins, shards, warnings };
}

/** Newest version that runs on `appVersion`, honouring an optional pin. Explains why not otherwise. */
export function pickVersion(
  plugin: RegistryPlugin,
  appVersion: string,
  opts: { pinned?: string; satisfies(v: string, range: string): boolean },
): { version?: RegistryVersion; reason?: string } {
  if (opts.pinned) {
    const exact = plugin.versions.find((v) => v.version === opts.pinned);
    if (!exact) return { reason: `Version ${opts.pinned} is not listed in the registry` };
    return isRunnable(exact, appVersion, opts.satisfies) ? { version: exact } : { reason: incompatibility(exact, appVersion) };
  }
  const latest = plugin.versions.find((v) => v.version === plugin.latest);
  if (latest && isRunnable(latest, appVersion, opts.satisfies)) return { version: latest };
  const runnable = plugin.versions.filter((v) => isRunnable(v, appVersion, opts.satisfies)).sort((a, b) => compare(b.version, a.version));
  if (runnable[0]) return { version: runnable[0] };
  return { reason: latest ? incompatibility(latest, appVersion) : 'No version is listed' };
}

function isRunnable(v: RegistryVersion, appVersion: string, satisfies: (version: string, range: string) => boolean): boolean {
  if (v.minAppVersion && compare(appVersion, v.minAppVersion) < 0) return false;
  return v.engines.api === 1 && satisfies(appVersion, v.engines.kekenik);
}

function incompatibility(v: RegistryVersion, appVersion: string): string {
  if (v.minAppVersion && compare(appVersion, v.minAppVersion) < 0) return `Version ${v.version} needs Kekenik Code ${v.minAppVersion} or newer (this is ${appVersion})`;
  return `Version ${v.version} needs Kekenik Code ${v.engines.kekenik} (this is ${appVersion})`;
}
