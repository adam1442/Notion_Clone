/** Target-framework-moniker parsing without any hardcoded list of versions: net11.0, net12.0, net99.1 … all work. */

export type TfmFamily = 'net' | 'netcoreapp' | 'netstandard' | 'netframework' | 'unknown';

export interface ParsedTfm {
  raw: string;
  family: TfmFamily;
  major: number;
  minor: number;
  /** OS suffix such as `windows10.0.19041` (net6.0-windows…). */
  platform?: string;
}

export function parseTfm(raw: string): ParsedTfm {
  const s = raw.trim();
  let m = /^net(\d+)\.(\d+)(?:-([a-z]+[\d.]*))?$/i.exec(s);
  if (m && Number(m[1]) >= 5) return { raw: s, family: 'net', major: Number(m[1]), minor: Number(m[2]), platform: m[3] };
  m = /^netcoreapp(\d+)\.(\d+)$/i.exec(s);
  if (m) return { raw: s, family: 'netcoreapp', major: Number(m[1]), minor: Number(m[2]) };
  m = /^netstandard(\d+)\.(\d+)$/i.exec(s);
  if (m) return { raw: s, family: 'netstandard', major: Number(m[1]), minor: Number(m[2]) };
  m = /^net(\d)(\d)(\d)?$/i.exec(s);
  if (m) return { raw: s, family: 'netframework', major: Number(m[1]), minor: Number(m[2]) };
  m = /^v(\d+)\.(\d+)(?:\.(\d+))?$/i.exec(s);
  if (m) return { raw: s, family: 'netframework', major: Number(m[1]), minor: Number(m[2]) };
  return { raw: s, family: 'unknown', major: 0, minor: 0 };
}

/** net5.0+ (the unified .NET). */
export const isModernNet = (t: ParsedTfm): boolean => t.family === 'net';

export function isAtLeastNet(tfm: string, major: number): boolean {
  const t = parseTfm(tfm);
  return t.family === 'net' && t.major >= major;
}

/** Highest modern TFM of a list (by numeric version), if any. */
export function highestModernTfm(tfms: readonly string[]): string | undefined {
  let best: ParsedTfm | undefined;
  for (const raw of tfms) {
    const t = parseTfm(raw);
    if (t.family !== 'net') continue;
    if (!best || t.major > best.major || (t.major === best.major && t.minor > best.minor)) best = t;
  }
  return best?.raw;
}

/** Framework package shown under Dependencies ▸ Frameworks. */
export function frameworkFor(tfm: string): { name: string; version: string } {
  const t = parseTfm(tfm);
  const v = `${t.major}.${t.minor}`;
  switch (t.family) {
    case 'net':
    case 'netcoreapp':
      return { name: 'Microsoft.NETCore.App', version: v };
    case 'netstandard':
      return { name: 'NETStandard.Library', version: v };
    case 'netframework':
      return { name: '.NET Framework', version: v };
    default:
      return { name: tfm, version: '' };
  }
}

/** LangVersion → default "is C# 10+ available" decision used for file-scoped namespaces. */
export function supportsFileScopedNamespaces(tfms: readonly string[], langVersion?: string): boolean {
  const lv = (langVersion ?? '').trim().toLowerCase();
  if (lv) {
    if (['latest', 'latestmajor', 'preview', 'default'].includes(lv)) {
      // `default` still depends on the TFM; the others are always new enough.
      if (lv !== 'default') return true;
    } else {
      const n = Number.parseFloat(lv);
      if (!Number.isNaN(n)) return n >= 10;
    }
  }
  if (tfms.length === 0) return true; // SDK-less guess: modern
  return tfms.every((t) => {
    const p = parseTfm(t);
    return p.family === 'net' && p.major >= 6;
  });
}
