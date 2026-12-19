import { platform } from '@/app/services';
import { listProjectModels } from '@/features/project/pickProject';
import type { ProjectModel } from '@/features/project/types';
import { getRuntime } from '@/features/xaml/project/runtime/service';
import { readText } from '@/platform/fsUtils';
import { dirname, isUnder } from '@/platform/path';

export interface DbContextInfo { name: string; fullName: string; file: string }

const EF_RE = /EntityFrameworkCore/i;
export const isEfProject = (m: ProjectModel): boolean => m.packageRefs.some((p) => EF_RE.test(p.id));
export const efProjects = (): ProjectModel[] => listProjectModels().filter(isEfProject);
export const hasDesignPackage = (m: ProjectModel): boolean => m.packageRefs.some((p) => /^Microsoft\.EntityFrameworkCore\.(Design|Tools)$/i.test(p.id));

/** Version of the Microsoft.EntityFrameworkCore* package family used by the project (numeric versions only). */
export function efCoreVersion(m: ProjectModel): string | undefined {
  const pick = (re: RegExp): string | undefined => m.packageRefs.find((p) => re.test(p.id) && /^\d+\.\d+\.\d+/.test(p.version ?? ''))?.version;
  return pick(/^Microsoft\.EntityFrameworkCore$/i) ?? pick(/^Microsoft\.EntityFrameworkCore\./i);
}

/** Projects that can act as EF startup project: anything that is not a plain class library. */
export const startupCandidates = (): ProjectModel[] => {
  const all = listProjectModels();
  const exe = all.filter((m) => m.kind !== 'library' && !/^library$/i.test(m.properties.OutputType ?? ''));
  return exe.length ? exe : all;
};

const baseOf = (b: string): string => b.replace(/<.*$/, '').split('.').pop() ?? b;

/** DbContext classes of a project from the C# index (transitive: `AppDb : IdentityDbContext<…>` and `Special : AppDb`). */
export function contextsFromIndex(projectPath: string): DbContextInfo[] {
  const dir = dirname(projectPath);
  const rt = getRuntime();
  if (!rt) return [];
  const derived = new Set<string>(['DbContext']);
  const types = rt.allProjects().flatMap((p) => Array.from(p.cs.allTypes()));
  for (let pass = 0; pass < 6; pass++) {
    let grew = false;
    for (const t of types) if (!derived.has(t.name) && t.bases.some((b) => derived.has(baseOf(b)) || /DbContext$/.test(baseOf(b)))) { derived.add(t.name); grew = true; }
    if (!grew) break;
  }
  const out: DbContextInfo[] = [];
  for (const t of types) {
    if (t.isAbstract || t.name === 'DbContext' || !t.bases.some((b) => derived.has(baseOf(b)))) continue;
    const part = t.parts.find((x) => isUnder(dir, x.file));
    if (part) out.push({ name: t.name, fullName: t.fullName, file: part.file });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Text fallback when no C# index is running: bounded scan of *.cs files for `class X : …DbContext`. */
export async function contextsFromText(projectPath: string, maxFiles = 500): Promise<DbContextInfo[]> {
  const fs = platform().fs;
  const out: DbContextInfo[] = [];
  const queue = [dirname(projectPath)];
  let seen = 0;
  const re = /(?:namespace\s+([\w.]+)[\s\S]*?)?\bclass\s+(\w+)\s*(?:<[^>]*>)?\s*:\s*[\w.]*DbContext\b/g;
  while (queue.length && seen < maxFiles) {
    const dir = queue.shift() as string;
    const entries = await fs.readDir(dir).catch(() => []);
    for (const e of entries) {
      if (e.kind === 'dir') { if (!/^(bin|obj|\.git|node_modules|\.vs|Migrations)$/i.test(e.name)) queue.push(e.path); continue; }
      if (!/\.cs$/i.test(e.name) || e.size > 400 * 1024 || ++seen > maxFiles) continue;
      const text = await readText(fs, e.path).catch(() => '');
      re.lastIndex = 0;
      const ns = /namespace\s+([\w.]+)/.exec(text)?.[1];
      for (let m = re.exec(text); m; m = re.exec(text)) out.push({ name: m[2], fullName: ns ? `${ns}.${m[2]}` : m[2], file: e.path });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function findContexts(projectPath: string): Promise<DbContextInfo[]> {
  const idx = contextsFromIndex(projectPath);
  return idx.length ? idx : contextsFromText(projectPath);
}
