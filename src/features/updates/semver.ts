/** Pure helpers for the update flow (checked by tests/suites/trust-updates-spell.ts). */

export interface UpdateManifest { version: string; notes: string; url: string; sha256: string; size: number; publishedAt?: string }

export interface ParsedVersion { major: number; minor: number; patch: number; pre: string[] }

const RE = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseVersion(v: string): ParsedVersion | null {
  const m = RE.exec(v.trim());
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split('.') : [] };
}

function comparePre(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1; // a release is newer than its pre-releases
  if (b.length === 0) return -1;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) { if (+x !== +y) return +x < +y ? -1 : 1; } else if (nx !== ny) return nx ? -1 : 1;
    else if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

/** -1 / 0 / 1 (semver precedence). `null` when either side is not a valid version. */
export function compareVersions(a: string, b: string): number | null {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return null;
  for (const k of ['major', 'minor', 'patch'] as const) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  return comparePre(x.pre, y.pre);
}

/** Where releases are published (the release workflow attaches `latest.json` to every GitHub Release). Used when the setting is blank. */
export const DEFAULT_MANIFEST_URL = 'https://github.com/adam1442/Notion_Clone/releases/latest/download/latest.json';

export const isHttps = (u: string): boolean => /^https:\/\//i.test(u.trim());

/** Replaces `{channel}` and enforces HTTPS. A blank setting falls back to the built-in GitHub Releases manifest. */
export function resolveManifestUrl(setting: string, channel: string): { url?: string; error?: string } {
  const raw = (setting ?? '').trim().replace(/\{channel\}/g, encodeURIComponent(channel)) || DEFAULT_MANIFEST_URL;
  if (!isHttps(raw)) return { error: 'The update manifest URL must start with https://.' };
  return { url: raw };
}

export function parseManifest(text: string, manifestUrl: string): { manifest?: UpdateManifest; error?: string } {
  if (text.length > 256 * 1024) return { error: 'The update manifest is unexpectedly large.' };
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return { error: 'The update manifest is not valid JSON.' }; }
  if (!raw || typeof raw !== 'object') return { error: 'The update manifest is not an object.' };
  const o = raw as Record<string, unknown>;
  if (typeof o.version !== 'string' || !parseVersion(o.version)) return { error: 'The manifest has no valid “version” (expected 1.2.3).' };
  if (typeof o.url !== 'string' || !o.url) return { error: 'The manifest has no “url”.' };
  let url: string;
  try { url = new URL(o.url, manifestUrl).toString(); } catch { return { error: 'The manifest “url” is invalid.' }; }
  if (!isHttps(url)) return { error: 'The update download URL must use https://.' };
  if (typeof o.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(o.sha256.trim())) return { error: 'The manifest has no valid “sha256” (64 hex digits).' };
  if (typeof o.size !== 'number' || !Number.isFinite(o.size) || o.size <= 0) return { error: 'The manifest has no valid “size” in bytes.' };
  return {
    manifest: {
      version: o.version.trim().replace(/^v/, ''),
      notes: typeof o.notes === 'string' ? o.notes.slice(0, 8000) : '',
      url,
      sha256: o.sha256.trim().toLowerCase(),
      size: Math.floor(o.size),
      publishedAt: typeof o.publishedAt === 'string' ? o.publishedAt.slice(0, 40) : undefined,
    },
  };
}

/** Parses the output of `certutil -hashfile <f> SHA256` (the hash is the first 64-hex line, spaces allowed on old builds). */
export function parseCertutilHash(out: string): string | null {
  for (const line of out.split(/\r?\n/)) {
    const h = line.replace(/\s+/g, '').toLowerCase();
    if (/^[0-9a-f]{64}$/.test(h)) return h;
  }
  return null;
}

export const formatBytes = (n: number): string => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
