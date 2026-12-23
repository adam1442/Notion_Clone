/**
 * W5: pure parsers/decisions for `dotnet --list-sdks` / `--list-runtimes` (no process access → unit-testable on any OS).
 * Rule: never claim an SDK or runtime that was not listed.
 */
export interface SdkEntry {
  version: string;
  major: number;
  minor: number;
  patch: number;
  /** `preview.3.26123.4` / `rc.1…` (empty for stable). */
  pre: string;
  path: string;
}

const SDK_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?\s*(?:\[(.*)\])?\s*$/;

export function parseSdks(stdout: string): SdkEntry[] {
  const out: SdkEntry[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const m = SDK_RE.exec(line.trim());
    if (m) out.push({ version: `${m[1]}.${m[2]}.${m[3]}${m[4] ? `-${m[4]}` : ''}`, major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ?? '', path: m[5] ?? '' });
  }
  return out;
}

const cmp = (a: SdkEntry, b: SdkEntry): number => a.major - b.major || a.minor - b.minor || a.patch - b.patch || (a.pre === b.pre ? 0 : !a.pre ? 1 : !b.pre ? -1 : a.pre < b.pre ? -1 : 1);

/** The SDK `dotnet` itself would use without a global.json (highest stable; a preview only when no stable SDK exists or `allowPrerelease`). */
export function pickSdk(list: SdkEntry[], allowPrerelease = false): SdkEntry | undefined {
  const pool = allowPrerelease ? list : list.filter((s) => !s.pre);
  const use = pool.length ? pool : list;
  return [...use].sort(cmp).pop();
}

export interface SdkInfo {
  installed: boolean;
  /** Empty when nothing is installed. */
  sdk: string;
  /** `net11.0` … of the picked SDK; `net11.0` only as an *advisory default* when nothing is installed (see `installed`). */
  tfm: string;
  all: string[];
}

export function sdkInfoFrom(stdout: string | undefined): SdkInfo {
  const list = stdout ? parseSdks(stdout) : [];
  const best = pickSdk(list);
  if (!best) return { installed: false, sdk: '', tfm: 'net11.0', all: [] };
  return { installed: true, sdk: best.version, tfm: `net${best.major}.${best.minor}`, all: list.map((s) => s.version) };
}

/** `-f` value for `dotnet new` : the TFM of the installed SDK; null when none (never guess). */
export const dotnetNewFramework = (info: SdkInfo, windows = false): string | null => (info.installed ? `${info.tfm}${windows ? '-windows' : ''}` : null);

export interface RuntimeEntry {
  name: string;
  version: string;
  major: number;
}

export function parseRuntimes(stdout: string): RuntimeEntry[] {
  const out: RuntimeEntry[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^(Microsoft\.[\w.]+)\s+(\d+)\.(\d+)\.(\d+)(?:-[\w.]+)?\s*\[/.exec(line.trim());
    if (m) out.push({ name: m[1], version: `${m[2]}.${m[3]}.${m[4]}`, major: +m[2] });
  }
  return out;
}

export interface DesktopCheck {
  tfm: string;
  major: number;
  ok: boolean;
  installedMajors: number[];
  message: string;
}

/** Windows Desktop runtime needed by the project's `-windows` TFMs (WPF). Default roll-forward (Minor) means the *major* must be installed. */
export function desktopRuntimeCheck(tfms: string[], runtimesStdout: string | undefined): DesktopCheck[] {
  if (runtimesStdout === undefined) return [];
  const have = [...new Set(parseRuntimes(runtimesStdout).filter((r) => r.name === 'Microsoft.WindowsDesktop.App').map((r) => r.major))].sort((a, b) => a - b);
  const out: DesktopCheck[] = [];
  for (const tfm of tfms) {
    const m = /^net(\d+)\.\d+-windows/i.exec(tfm.trim());
    if (!m) continue;
    const major = +m[1];
    const ok = have.includes(major);
    out.push({ tfm, major, ok, installedMajors: have, message: ok ? `.NET ${major} Desktop Runtime found.` : `${tfm} needs the .NET ${major} Desktop Runtime (Microsoft.WindowsDesktop.App ${major}.x), installed: ${have.length ? have.map((h) => `${h}.x`).join(', ') : 'none'}. Install it from https://dotnet.microsoft.com/download/dotnet/${major}.0 (".NET Desktop Runtime").` });
  }
  return out;
}

/** Message when the SDK is newer than what a language-server build was verified against (`maxSdkMajor`), else null. */
export const sdkNewerThanServer = (sdkMajor: number, maxSdkMajor: number, serverLabel = 'the bundled C# language server'): string | null =>
  sdkMajor > maxSdkMajor ? `.NET SDK ${sdkMajor} is newer than ${serverLabel} was tested with (SDK ${maxSdkMajor}). IntelliSense may lag behind new C# syntax; update the language server (Output ▸ Language Server).` : null;
