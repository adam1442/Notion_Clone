/** Pure parsing of `dotnet --list-sdks / --list-runtimes / --info` and `global.json` roll-forward resolution. Never throws on odd text. */

export interface SdkInfo { version: string; path: string; major: number }
export interface RuntimeInfo { name: string; version: string; path: string }
export interface DotnetInfoText { version?: string; rid?: string; basePath?: string; hostVersion?: string; osName?: string; architecture?: string }

const norm = (p: string): string => p.replace(/\\/g, '/');

/** `8.0.404 [C:\Program Files\dotnet\sdk]` */
export function parseSdks(text: string): SdkInfo[] {
  const out: SdkInfo[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d+\.\d+\.\d+(?:-[0-9A-Za-z.\-+]+)?)\s*\[(.*)\]\s*$/.exec(line);
    if (m) out.push({ version: m[1], path: norm(m[2]), major: Number(m[1].split('.')[0]) });
  }
  return out.sort((a, b) => compareVersions(a.version, b.version));
}

/** `Microsoft.NETCore.App 8.0.11 [C:\Program Files\dotnet\shared\Microsoft.NETCore.App]` */
export function parseRuntimes(text: string): RuntimeInfo[] {
  const out: RuntimeInfo[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z0-9_.]+)\s+(\d+\.\d+\.\d+(?:-[0-9A-Za-z.\-+]+)?)\s*\[(.*)\]\s*$/.exec(line);
    if (m) out.push({ name: m[1], version: m[2], path: norm(m[3]) });
  }
  return out;
}

export function parseInfo(text: string): DotnetInfoText {
  const pick = (re: RegExp): string | undefined => re.exec(text)?.[1]?.trim();
  return {
    version: pick(/^\s*Version:\s*(\S+)/m),
    rid: pick(/^\s*RID:\s*(\S+)/m),
    basePath: pick(/^\s*Base Path:\s*(.+)$/m),
    hostVersion: pick(/^\s*Host[\s\S]*?Version:\s*(\S+)/m),
    osName: pick(/^\s*OS Name:\s*(.+)$/m),
    architecture: pick(/^\s*Architecture:\s*(\S+)/m),
  };
}

/* ------------------------------------------------------------------ versions */

interface Ver { major: number; minor: number; patch: number; band: number; pre: string }

export function parseVersion(v: string): Ver | null {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.\-]+))?(?:\+.*)?$/.exec(v.trim());
  if (!m) return null;
  const patch = Number(m[3]);
  return { major: Number(m[1]), minor: Number(m[2]), patch, band: Math.floor(patch / 100), pre: m[4] ?? '' };
}

/** SemVer-ish comparison; prerelease sorts before release. Unparseable versions compare as equal. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  if (x.major !== y.major) return x.major - y.major;
  if (x.minor !== y.minor) return x.minor - y.minor;
  if (x.patch !== y.patch) return x.patch - y.patch;
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  const xs = x.pre.split('.');
  const ys = y.pre.split('.');
  for (let i = 0; i < Math.max(xs.length, ys.length); i++) {
    const p = xs[i];
    const q = ys[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const pn = /^\d+$/.test(p) ? Number(p) : NaN;
    const qn = /^\d+$/.test(q) ? Number(q) : NaN;
    if (!Number.isNaN(pn) && !Number.isNaN(qn)) {
      if (pn !== qn) return pn - qn;
    } else if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

export const highestSdk = (sdks: readonly SdkInfo[], stableOnly = false): SdkInfo | undefined =>
  sdks.filter((s) => !stableOnly || !parseVersion(s.version)?.pre).reduce<SdkInfo | undefined>((best, s) => (!best || compareVersions(s.version, best.version) > 0 ? s : best), undefined);

/**
 * Target frameworks the installed SDKs can build, derived purely from the SDK majors (`net11.0` shows up as soon as an
 * 11.x SDK is installed). An SDK of major N targets netN.0 and the older modern TFMs; .NET Standard is part of every SDK.
 */
export function supportedTfms(sdks: readonly SdkInfo[], oldestModern = 6): string[] {
  const majors = sdks.map((s) => s.major).filter((m) => Number.isFinite(m) && m >= 5);
  if (!majors.length) return [];
  const max = Math.max(...majors);
  const out: string[] = [];
  for (let m = max; m >= oldestModern; m--) out.push(`net${m}.0`);
  if (max >= oldestModern) out.push('netstandard2.1', 'netstandard2.0');
  return out;
}

/* ------------------------------------------------------------------ global.json */

export type RollForward = 'patch' | 'feature' | 'minor' | 'major' | 'latestPatch' | 'latestFeature' | 'latestMinor' | 'latestMajor' | 'disable';
export interface GlobalJson { version?: string; rollForward: RollForward; allowPrerelease: boolean }

const ROLL: readonly RollForward[] = ['patch', 'feature', 'minor', 'major', 'latestPatch', 'latestFeature', 'latestMinor', 'latestMajor', 'disable'];

/** Tolerates comments and trailing commas (the dotnet host does too). */
export function parseGlobalJson(text: string): GlobalJson | null {
  try {
    const cleaned = text.replace(/^\uFEFF/, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"\\])\/\/.*$/gm, '$1').replace(/,\s*([}\]])/g, '$1');
    const j = JSON.parse(cleaned) as { sdk?: { version?: unknown; rollForward?: unknown; allowPrerelease?: unknown } };
    const sdk = j.sdk ?? {};
    const rf = typeof sdk.rollForward === 'string' ? (ROLL.find((r) => r.toLowerCase() === (sdk.rollForward as string).toLowerCase()) ?? 'latestPatch') : 'latestPatch';
    return { version: typeof sdk.version === 'string' ? sdk.version : undefined, rollForward: rf, allowPrerelease: typeof sdk.allowPrerelease === 'boolean' ? sdk.allowPrerelease : true };
  } catch {
    return null;
  }
}

export interface SdkResolution {
  used?: SdkInfo;
  requested?: string;
  rollForward?: RollForward;
  allowPrerelease?: boolean;
  source: 'global.json' | 'highest';
  globalJsonPath?: string;
  warning?: string;
}

const groupKey = (v: Ver): [number, number, number] => [v.major, v.minor, v.band];
const cmpGroup = (a: [number, number, number], b: [number, number, number]): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** Which installed SDK would `dotnet` pick for this global.json? (mirrors the documented roll-forward policies) */
export function resolveSdk(sdks: readonly SdkInfo[], gj: GlobalJson | null, globalJsonPath?: string): SdkResolution {
  if (!gj || !gj.version) {
    const h = highestSdk(sdks, false);
    return { used: h, source: 'highest', warning: sdks.length ? undefined : 'No .NET SDK found. Install one from https://dot.net.' };
  }
  const req = parseVersion(gj.version);
  const base: SdkResolution = { requested: gj.version, rollForward: gj.rollForward, allowPrerelease: gj.allowPrerelease, source: 'global.json', globalJsonPath };
  if (!req) return { ...base, used: highestSdk(sdks), warning: `global.json: unsupported version “${gj.version}”.` };
  const allowed = sdks.filter((s) => gj.allowPrerelease || !parseVersion(s.version)?.pre);
  const exact = allowed.find((s) => compareVersions(s.version, gj.version!) === 0);
  const ge = allowed.filter((s) => compareVersions(s.version, gj.version!) >= 0);
  const verOf = (s: SdkInfo): Ver => parseVersion(s.version)!;
  const highest = (l: SdkInfo[]): SdkInfo | undefined => l.reduce<SdkInfo | undefined>((b, s) => (!b || compareVersions(s.version, b.version) > 0 ? s : b), undefined);
  const lowestGroupThenHighest = (l: SdkInfo[]): SdkInfo | undefined => {
    if (!l.length) return undefined;
    const min = l.map((s) => groupKey(verOf(s))).reduce((a, b) => (cmpGroup(a, b) <= 0 ? a : b));
    return highest(l.filter((s) => cmpGroup(groupKey(verOf(s)), min) === 0));
  };
  const sameMinor = (s: SdkInfo): boolean => verOf(s).major === req.major && verOf(s).minor === req.minor;
  const sameMajor = (s: SdkInfo): boolean => verOf(s).major === req.major;
  const sameBand = (s: SdkInfo): boolean => sameMinor(s) && verOf(s).band === req.band;
  let used: SdkInfo | undefined;
  switch (gj.rollForward) {
    case 'disable': used = exact; break;
    case 'latestPatch': used = highest(ge.filter(sameBand)); break;
    case 'latestFeature': used = highest(ge.filter(sameMinor)); break;
    case 'latestMinor': used = highest(ge.filter(sameMajor)); break;
    case 'latestMajor': used = highest(ge); break;
    case 'patch': used = exact ?? highest(ge.filter(sameBand)); break;
    case 'feature': used = exact ?? lowestGroupThenHighest(ge.filter(sameMinor)); break;
    case 'minor': used = exact ?? lowestGroupThenHighest(ge.filter(sameMajor)); break;
    case 'major': used = exact ?? lowestGroupThenHighest(ge); break;
  }
  if (!used) {
    const inst = sdks.map((s) => s.version).join(', ') || 'none';
    return { ...base, warning: `global.json requires SDK ${gj.version} (rollForward: ${gj.rollForward}) but it is not installed. Installed: ${inst}.` };
  }
  return { ...base, used };
}
