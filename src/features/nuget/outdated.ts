/** Pure parsers: `dotnet list package --outdated --format json` and `nuget.config` package sources. */
export interface OutdatedPackage {
  projectPath: string;
  id: string;
  requested: string;
  resolved: string;
  latest: string;
  framework?: string;
}

interface RawPkg { id?: string; requestedVersion?: string; resolvedVersion?: string; latestVersion?: string }
interface RawFramework { framework?: string; topLevelPackages?: RawPkg[]; transitivePackages?: RawPkg[] }
interface RawProject { path?: string; frameworks?: RawFramework[] }

export function parseOutdatedJson(text: string): OutdatedPackage[] {
  const start = text.indexOf('{');
  if (start < 0) return [];
  let j: { projects?: RawProject[] };
  try {
    j = JSON.parse(text.slice(start)) as { projects?: RawProject[] };
  } catch {
    return [];
  }
  const out = new Map<string, OutdatedPackage>();
  for (const p of j.projects ?? []) {
    for (const fw of p.frameworks ?? []) {
      for (const pkg of fw.topLevelPackages ?? []) {
        if (!pkg.id || !pkg.latestVersion) continue;
        const projectPath = (p.path ?? '').replace(/\\/g, '/');
        const key = `${projectPath}|${pkg.id}`.toLowerCase();
        if (!out.has(key)) out.set(key, { projectPath, id: pkg.id, requested: pkg.requestedVersion ?? '', resolved: pkg.resolvedVersion ?? '', latest: pkg.latestVersion, framework: fw.framework });
      }
    }
  }
  return [...out.values()];
}

export interface PackageSource { key: string; url: string; enabled: boolean }

/** Parses `<packageSources>` / `<disabledPackageSources>` and honours `<clear />`. Credentials are never read. */
export function parseNugetConfig(text: string): { sources: PackageSource[]; cleared: boolean } {
  const block = /<packageSources>([\s\S]*?)<\/packageSources>/i.exec(text)?.[1] ?? '';
  const disabled = new Set<string>();
  const dis = /<disabledPackageSources>([\s\S]*?)<\/disabledPackageSources>/i.exec(text)?.[1] ?? '';
  for (const m of dis.matchAll(/<add\b[^>]*\bkey\s*=\s*"([^"]*)"[^>]*\bvalue\s*=\s*"true"/gi)) disabled.add(m[1]);
  const sources: PackageSource[] = [];
  let cleared = false;
  for (const m of block.matchAll(/<(clear|add)\b([^>]*)\/?>/gi)) {
    if (m[1].toLowerCase() === 'clear') {
      sources.length = 0;
      cleared = true;
      continue;
    }
    const key = /\bkey\s*=\s*"([^"]*)"/i.exec(m[2])?.[1];
    const value = /\bvalue\s*=\s*"([^"]*)"/i.exec(m[2])?.[1];
    if (key && value) sources.push({ key, url: value, enabled: !disabled.has(key) });
  }
  return { sources, cleared };
}
