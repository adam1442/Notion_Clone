import { platform } from '@/app/services';
import { dirname, join } from '@/platform/path';
import { modelFor, useProjects } from '@/features/project/projectStore';
import type { ProjectModel } from '@/features/project/types';
import { getSetting } from '@/features/settings/api';
import { detectFrameworks, scanText } from './scan';
import type { ProjectTests } from './types';

export { detectFrameworks, owningTestProject, replaceFileEntries, scanText } from './scan';

const SKIP_DIRS = new Set(['bin', 'obj', 'node_modules', '.git', '.vs', '.idea', 'packages', 'TestResults']);

const yieldMain = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function collectFiles(root: string, cap: number): Promise<string[]> {
  const fs = platform().fs;
  const out: string[] = [];
  const stack = [root];
  while (stack.length && out.length < cap) {
    const dir = stack.pop() as string;
    let list;
    try {
      list = await fs.readDir(dir);
    } catch {
      continue;
    }
    if (dir !== root && list.some((e) => e.kind === 'file' && /\.(cs|fs|vb)proj$/i.test(e.name))) continue; // nested project owns its files
    for (const e of list) {
      if (e.kind === 'dir') {
        if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) stack.push(e.path);
      } else if (e.kind === 'file' && /\.cs$/i.test(e.name) && !/\.g(\.i)?\.cs$/i.test(e.name) && e.size < 1_000_000) out.push(e.path);
    }
  }
  return out;
}

/** Lists the test projects of the workspace (needs the background project loader to have produced models). */
export function testProjectsOfWorkspace(): ProjectModel[] {
  const refs = useProjects.getState().refs;
  const out: ProjectModel[] = [];
  for (const r of refs) {
    const m = modelFor(r.path);
    if (m && m.language === 'csharp' && detectFrameworks(m).isTest) out.push(m);
  }
  return out;
}

export function emptyProject(m: ProjectModel): ProjectTests {
  const { frameworks } = detectFrameworks(m);
  return { path: m.path, name: m.name, dir: dirname(m.path), assembly: m.assemblyName || m.name, tfms: m.targetFrameworks, frameworks, entries: [], classes: {} };
}

/** Scans one project's sources. Yields to the UI between files, bounded by `tests.maxFiles`. */
export async function scanProject(m: ProjectModel, shouldStop: () => boolean = () => false): Promise<ProjectTests> {
  const base = emptyProject(m);
  const fs = platform().fs;
  const files = await collectFiles(base.dir, Math.max(100, getSetting<number>('tests.maxScanFiles') || 3000));
  for (let i = 0; i < files.length; i++) {
    if (shouldStop()) break;
    try {
      const text = new TextDecoder().decode(await fs.readBytes(files[i]));
      const r = scanText(files[i], text, m.path, base.frameworks);
      base.entries.push(...r.entries);
      Object.assign(base.classes, r.classes);
    } catch { /* unreadable file: skip */ }
    if (i % 12 === 11) await yieldMain();
  }
  base.entries.sort((a, b) => a.cls.localeCompare(b.cls) || (a.line ?? 0) - (b.line ?? 0));
  base.staticAt = Date.now();
  return base;
}

export const buildOutputDir = (p: ProjectTests, tfm: string | undefined, config = 'Debug'): string[] =>
  (tfm ? [tfm] : p.tfms).map((t) => join(p.dir, 'bin', config, t));
