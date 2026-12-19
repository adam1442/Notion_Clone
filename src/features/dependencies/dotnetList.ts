/**
 * Parser for `dotnet list <target> package [--outdated|--vulnerable|--deprecated] [--include-transitive] --format json`.
 * Shape (SDK 7.0.200+, documented by Microsoft; NOT verified against an installed SDK in this environment):
 * { version, parameters, problems?: [{project?, level, text}], sources?, projects: [{ path, frameworks?: [{ framework,
 *   topLevelPackages?: [pkg], transitivePackages?: [pkg] }] }] }
 * pkg = { id, requestedVersion?, resolvedVersion, latestVersion?, vulnerabilities?: [{severity, advisoryurl}],
 *         deprecationReasons?: string[], alternativePackage?: {id, versionRange} }
 * Keys are read case-insensitively and every field is optional, so small SDK differences degrade instead of failing.
 */
export type VulnSeverity = 'Low' | 'Moderate' | 'High' | 'Critical' | 'Unknown';
export interface Vuln { severity: VulnSeverity; url: string }
export interface PkgEntry {
  project: string;
  framework: string;
  id: string;
  requested?: string;
  resolved?: string;
  latest?: string;
  transitive: boolean;
  vulns: Vuln[];
  deprecated?: { reasons: string[]; alternative?: string };
}
export interface ParsedList { entries: PkgEntry[]; problems: string[] }

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const get = (o: Json, key: string): unknown => { const k = Object.keys(o).find((x) => x.toLowerCase() === key.toLowerCase()); return k === undefined ? undefined : o[k]; };
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObj) : []);

export const SEVERITY_RANK: Record<VulnSeverity, number> = { Unknown: 0, Low: 1, Moderate: 2, High: 3, Critical: 4 };
export function toSeverity(s: unknown): VulnSeverity {
  const t = String(s ?? '').toLowerCase();
  return t === 'critical' ? 'Critical' : t === 'high' ? 'High' : t === 'moderate' || t === 'medium' ? 'Moderate' : t === 'low' ? 'Low' : 'Unknown';
}

/** Takes the JSON object out of stdout even when the CLI printed warnings before it. */
export function extractJson(stdout: string): string | null {
  const a = stdout.indexOf('{');
  const b = stdout.lastIndexOf('}');
  return a >= 0 && b > a ? stdout.slice(a, b + 1) : null;
}

export function parsePackageList(stdout: string): ParsedList {
  const text = extractJson(stdout);
  if (!text) return { entries: [], problems: [] };
  let root: unknown;
  try { root = JSON.parse(text); } catch { return { entries: [], problems: ['The dotnet output is not valid JSON.'] }; }
  if (!isObj(root)) return { entries: [], problems: [] };
  const problems = arr(get(root, 'problems')).map((p) => `${str(get(p, 'project')) ? `${str(get(p, 'project'))}: ` : ''}${str(get(p, 'text')) ?? ''}`.trim()).filter(Boolean);
  const entries: PkgEntry[] = [];
  for (const pr of arr(get(root, 'projects'))) {
    const project = str(get(pr, 'path')) ?? '';
    for (const fw of arr(get(pr, 'frameworks'))) {
      const framework = str(get(fw, 'framework')) ?? '';
      for (const [list, transitive] of [[get(fw, 'topLevelPackages'), false], [get(fw, 'transitivePackages'), true]] as const) {
        for (const p of arr(list)) {
          const id = str(get(p, 'id'));
          if (!id) continue;
          const alt = get(p, 'alternativePackage');
          const reasons = get(p, 'deprecationReasons');
          entries.push({
            project, framework, id, transitive,
            requested: str(get(p, 'requestedVersion')), resolved: str(get(p, 'resolvedVersion')), latest: str(get(p, 'latestVersion')),
            vulns: arr(get(p, 'vulnerabilities')).map((v) => ({ severity: toSeverity(get(v, 'severity')), url: str(get(v, 'advisoryurl')) ?? str(get(v, 'advisoryUrl')) ?? '' })),
            deprecated: Array.isArray(reasons) && reasons.length ? { reasons: reasons.map(String), alternative: isObj(alt) ? str(get(alt, 'id')) : undefined } : undefined,
          });
        }
      }
    }
  }
  return { entries, problems };
}

export const OFFLINE_RE = /NU1301|NU1801|Unable to load the service index|Unable to find package|No such host is known|timed out|actively refused|name or service not known|nodename nor servname|The SSL connection could not be established|An error occurred while sending the request/i;
export const NO_ASSETS_RE = /assets file|project\.assets\.json|run a NuGet restore|Please run restore|NETSDK1004|NU1100/i;

export function explainFailure(text: string): string {
  if (OFFLINE_RE.test(text)) return 'The NuGet source is unreachable (offline, proxy or firewall). Vulnerability, outdated and deprecated checks need network access; try again when online.';
  if (NO_ASSETS_RE.test(text)) return 'The project has not been restored yet. Run “dotnet restore” (Build ▸ Restore NuGet Packages) and check again.';
  return text.trim().split(/\r?\n/).filter(Boolean).slice(0, 6).join('\n') || 'dotnet list package failed.';
}

/** Compares NuGet versions loosely (numeric parts first, then pre-release < release). */
export function compareVersions(a: string, b: string): number {
  const split = (v: string): { n: number[]; pre: string } => { const [core, pre = ''] = v.replace(/\+.*$/, '').split('-', 2); return { n: core.split('.').map((x) => parseInt(x, 10) || 0), pre }; };
  const x = split(a); const y = split(b);
  for (let i = 0; i < Math.max(x.n.length, y.n.length); i++) { const d = (x.n[i] ?? 0) - (y.n[i] ?? 0); if (d) return d < 0 ? -1 : 1; }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}
